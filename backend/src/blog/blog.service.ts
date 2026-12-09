import {
  BadRequestException,
  ForbiddenException,
  ConflictException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Error as MongooseError, isValidObjectId, Model, PipelineStage, Types } from 'mongoose';
import { CommentResponseDto } from './dto/comment-response.dto';
import { CreatePostDto } from './dto/create-post.dto';
import { LikeResponseDto } from './dto/like-response.dto';
import { MyPostsPage } from './dto/my-post-response.dto';
import { PostResponseDto } from './dto/post-response.dto';
import { AuthorPageDto, ItineraryCardDto } from './dto/author-page.dto';
import {
  PublicAuthorDto,
  PublicPostDetailDto,
  PublicPostsPage,
  PublicPostSummaryDto,
} from './dto/public-post-response.dto';
import { TagPostsPage, TagsPage } from './dto/tag-response.dto';
import { UpdatePostDto } from './dto/update-post.dto';
import { commentTextError } from './comment-rules';
import { Comment, CommentDocument } from './schemas/comment.schema';
import { Like, LikeDocument } from './schemas/like.schema';
import { Post, PostDocument, PostStatus } from './schemas/post.schema';
import { escapeRegex, normalizeTags } from './tag-rules';
import { PAGE_SIZE, paginate, skipFor } from '../common/pagination/pagination';
import { AccountStatus, User, UserDocument, UserRole } from '../users/schemas/user.schema';
import { Itinerary, ItineraryDocument, ItineraryVisibility } from '../itineraries/schemas/itinerary.schema';
import { ImageCategory, MAX_IMAGES } from '../uploads/uploads.constants';
import { UploadedImage, UploadsService } from '../uploads/uploads.service';
import { AttachedImageResponseDto, RemovedImageResponseDto } from './dto/post-image-response.dto';

// BLG-10: an image reference stored on a post
type PostImage = { _id: Types.ObjectId; url: string };

// BLG-02: list rows show the first 200 characters of the body
const EXCERPT_LENGTH = 200;

// BLG-02, BLG-09: fields read for a public list row (the same with or without search)
const PUBLIC_LIST_FIELDS = 'title author content tags images likesCount commentsCount createdAt';

// ACC-12: comments of deactivated (or missing) accounts are shown under this name
const DELETED_USER = 'Deleted user';

type PublicUser = { name: string; deactivated: boolean };

const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;

// Only published, non-hidden posts are public
const VISIBLE_POSTS = { status: PostStatus.PUBLISHED, isHidden: { $ne: true } };

const DUPLICATE_KEY = 11000;

@Injectable()
export class BlogService {
  constructor(
    @InjectModel(Post.name) private readonly postModel: Model<PostDocument>,
    @InjectModel(Like.name) private readonly likeModel: Model<LikeDocument>,
    @InjectModel(Comment.name) private readonly commentModel: Model<CommentDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly uploads: UploadsService,
    // BLG-12: read-only, for the author's public itineraries (registered in BlogModule for BLG-13)
    @InjectModel(Itinerary.name) private readonly itineraryModel: Model<ItineraryDocument>,
  ) {}

  // BLG-01: the author always comes from the logged-in user, never from the request body
  async create(authorId: string, dto: CreatePostDto): Promise<PostResponseDto> {
    // BLG-08: tags are re-checked in the service and by the schema validators
    const tags = normalizeTags(dto.tags);
    const post = await this.runDb('Could not create the post', () =>
      this.postModel.create({
        title: dto.title,
        content: dto.content,
        status: dto.status ?? PostStatus.DRAFT,
        tags,
        author: new Types.ObjectId(authorId),
      }),
    );
    return this.toResponse(post);
  }

  // BLG-03: the logged-in user's own posts, drafts and hidden posts included, newest first.
  // GEN-05: fixed page size of 10.
  async listMine(authorId: string, page = 1): Promise<MyPostsPage> {
    if (!authorId || !isValidObjectId(authorId)) {
      throw new UnauthorizedException('Not authenticated');
    }
    const filter = { author: new Types.ObjectId(authorId) };
    const [posts, total] = await Promise.all([
      this.postModel
        .find(filter)
        .select('title status createdAt likesCount commentsCount isHidden')
        .sort({ createdAt: -1, _id: -1 })
        .skip(skipFor(page))
        .limit(PAGE_SIZE)
        .lean<(Post & { _id: Types.ObjectId; createdAt: Date })[]>()
        .exec(),
      this.postModel.countDocuments(filter).exec(),
    ]);
    const items = posts.map((post) => ({
      id: post._id.toString(),
      title: post.title,
      status: post.status,
      createdAt: post.createdAt,
      likesCount: post.likesCount ?? 0,
      commentsCount: post.commentsCount ?? 0,
      hidden: post.isHidden === true,
    }));
    return paginate(items, total, page);
  }

  // BLG-02: public list of published, non-hidden posts, newest first, optional tag filter, page size 10 (GEN-05).
  // ACC-12: posts of deactivated authors are hidden.
  // BLG-09: with a search keyword, case-insensitive partial match in the title, the tags or the author name,
  // ordered by interaction score (likes + comments) descending, newest first as tie-breaker.
  async listPublished(tag: string | undefined, page = 1, search?: string): Promise<PublicPostsPage> {
    const deactivated = await this.runDb('Could not load the posts', () =>
      this.userModel.distinct('_id', { status: AccountStatus.DEACTIVATED }).exec(),
    );
    const filter = {
      ...VISIBLE_POSTS,
      author: { $nin: deactivated },
      ...(tag !== undefined ? { tags: String(tag).trim().toLowerCase() } : {}),
      ...(search !== undefined ? { $or: await this.searchConditions(search) } : {}),
    };
    const [posts, total] = await this.runDb('Could not load the posts', () =>
      Promise.all([
        search === undefined
          ? this.postModel
              .find(filter)
              .select(PUBLIC_LIST_FIELDS)
              .sort({ createdAt: -1, _id: -1 })
              .skip(skipFor(page))
              .limit(PAGE_SIZE)
              .lean<(Post & { _id: Types.ObjectId; createdAt: Date })[]>()
              .exec()
          : this.postModel.aggregate<Post & { _id: Types.ObjectId; createdAt: Date }>(this.rankedPage(filter, page)).exec(),
        this.postModel.countDocuments(filter).exec(),
      ]),
    );
    const users = await this.loadPublicUsers(posts.map((post) => post.author));
    const items = posts.map((post) => this.toPublicPostSummary(users, post));
    return paginate(items, total, page);
  }

  // BLG-02: one row of a public post list (GET /api/posts and the BLG-12 author page share it)
  private toPublicPostSummary(
    users: Map<string, PublicUser>,
    post: Post & { _id: Types.ObjectId; createdAt: Date },
  ): PublicPostSummaryDto {
    return {
      id: post._id.toString(),
      title: post.title,
      author: this.toPublicAuthor(users, post.author),
      createdAt: post.createdAt,
      excerpt: Array.from((post.content ?? '').trim()).slice(0, EXCERPT_LENGTH).join('').trim(),
      tags: post.tags ?? [],
      images: (post.images ?? []).map((image) => image.url),
      likesCount: post.likesCount ?? 0,
      commentsCount: post.commentsCount ?? 0,
    };
  }

  // BLG-12: public author page with the display name, join date, published posts (same items as GET /api/posts,
  // newest first, page size 10) and up to 10 public itineraries (ITN-20). ACC-12: a deactivated author is not shown;
  // a suspended author stays visible (ACC-16). Moderator and admin accounts have no author page.
  async getAuthorPage(authorId: unknown, page: unknown = 1): Promise<AuthorPageDto> {
    if (typeof authorId !== 'string' || !OBJECT_ID_PATTERN.test(authorId)) {
      throw new BadRequestException({ message: 'Validation failed', errors: { id: ['Author id must be a valid id'] } });
    }
    if (typeof page !== 'number' || !Number.isSafeInteger(page) || page < 1) {
      throw new BadRequestException({ message: 'Validation failed', errors: { page: ['Page must be at least 1'] } });
    }
    const user = await this.runDb('Could not load the author', () =>
      this.userModel
        .findById(authorId)
        .select('firstName lastName role status createdAt')
        .lean<{
          _id: Types.ObjectId;
          firstName?: string;
          lastName?: string;
          role?: UserRole;
          status?: AccountStatus;
          createdAt: Date;
        }>()
        .exec(),
    );
    // The schema default role is "user", so a document without a role counts as a user
    if (!user || (user.role ?? UserRole.USER) !== UserRole.USER || user.status === AccountStatus.DEACTIVATED) {
      throw new NotFoundException('Author not found');
    }

    const postFilter = { ...VISIBLE_POSTS, author: user._id };
    const [posts, total, itineraries] = await this.runDb('Could not load the author page', () =>
      Promise.all([
        this.postModel
          .find(postFilter)
          .select(PUBLIC_LIST_FIELDS)
          .sort({ createdAt: -1, _id: -1 })
          .skip(skipFor(page))
          .limit(PAGE_SIZE)
          .lean<(Post & { _id: Types.ObjectId; createdAt: Date })[]>()
          .exec(),
        this.postModel.countDocuments(postFilter).exec(),
        // PDF 6.5: private itineraries are accessible only to their owners; GEN-10 hidden ones are not shown
        this.itineraryModel
          .find({ userId: user._id, visibility: ItineraryVisibility.PUBLIC, isHidden: { $ne: true } })
          .select('title countryIds startDate updatedAt')
          .sort({ updatedAt: -1, _id: -1 })
          .limit(PAGE_SIZE)
          .lean<{ _id: Types.ObjectId; title: string; countryIds?: string[]; startDate: Date; updatedAt: Date }[]>()
          .exec(),
      ]),
    );

    // The author is already loaded, so the name is resolved once without another query
    const name = this.publicName(user);
    const users = new Map<string, PublicUser>([[user._id.toString(), { name, deactivated: false }]]);
    const publicItineraries: ItineraryCardDto[] = itineraries.map((itinerary) => ({
      id: itinerary._id.toString(),
      title: itinerary.title,
      countries: itinerary.countryIds ?? [],
      // A calendar date (YYYY-MM-DD), as the itinerary module shows it
      startDate:
        itinerary.startDate instanceof Date && !Number.isNaN(itinerary.startDate.getTime())
          ? itinerary.startDate.toISOString().slice(0, 10)
          : '',
      updatedAt: itinerary.updatedAt,
    }));
    return {
      authorId: user._id.toString(),
      name,
      joinDate: user.createdAt,
      posts: paginate(
        posts.map((post) => this.toPublicPostSummary(users, post)),
        total,
        page,
      ),
      publicItineraries,
    };
  }

  // BLG-09: the keyword is matched literally (regex characters escaped), case-insensitive, anywhere in the title,
  // any tag or the author's display name ("firstName lastName", as built in loadPublicUsers). Only user ids are read.
  private async searchConditions(search: string) {
    const keyword = escapeRegex(search.trim());
    const authors = await this.runDb('Could not load the posts', () =>
      this.userModel
        .distinct('_id', {
          $expr: {
            $regexMatch: {
              input: { $trim: { input: { $concat: [{ $ifNull: ['$firstName', ''] }, ' ', { $ifNull: ['$lastName', ''] }] } } },
              regex: keyword,
              options: 'i',
            },
          },
        })
        .exec(),
    );
    return [
      { title: { $regex: keyword, $options: 'i' } },
      { tags: { $regex: keyword, $options: 'i' } },
      { author: { $in: authors } },
    ];
  }

  // BLG-09: one page ordered by interaction score (likes + comments) descending, then newest first, then _id.
  // The score is computed in the pipeline only and is not returned or stored.
  private rankedPage(filter: PipelineStage.Match['$match'], page: number): PipelineStage[] {
    return [
      { $match: filter },
      { $addFields: { score: { $add: [{ $ifNull: ['$likesCount', 0] }, { $ifNull: ['$commentsCount', 0] }] } } },
      { $sort: { score: -1, createdAt: -1, _id: -1 } },
      { $skip: skipFor(page) },
      { $limit: PAGE_SIZE },
      { $project: Object.fromEntries(PUBLIC_LIST_FIELDS.split(' ').map((field) => [field, 1])) },
    ];
  }

  // BLG-02: public post page. 404 for an invalid id, a missing, draft or hidden post,
  // or a post by a deactivated author (ACC-12). Visible comments are shown oldest first (BLG-05).
  // BE-6 (BLG-03, BLG-04): a logged-in viewer who is the author also gets their own draft, with its status.
  // GEN-10: hidden content is visible only to its author and admins, so the author also gets their own hidden
  // post and an admin gets any hidden published post, marked "hidden". Admins still get 404 for other people's drafts.
  // BLG-10: the author also gets the image ids ("imageItems"), which removing an image needs.
  // The ownership check is part of the query, so anyone else gets the same 404 as for a missing post.
  async getPublished(postId: string, viewerId?: string, viewerIsAdmin = false): Promise<PublicPostDetailDto> {
    if (typeof postId !== 'string' || !OBJECT_ID_PATTERN.test(postId)) {
      throw new NotFoundException('Post not found');
    }
    const viewer =
      typeof viewerId === 'string' && OBJECT_ID_PATTERN.test(viewerId) ? new Types.ObjectId(viewerId) : undefined;
    const filter = viewer
      ? {
          _id: new Types.ObjectId(postId),
          $or: [VISIBLE_POSTS, { author: viewer }, ...(viewerIsAdmin ? [{ status: PostStatus.PUBLISHED }] : [])],
        }
      : { _id: new Types.ObjectId(postId), ...VISIBLE_POSTS };
    const post = await this.runDb('Could not load the post', () =>
      this.postModel
        .findOne(filter)
        .select('title author content tags images likesCount createdAt status isHidden')
        .lean<Post & { _id: Types.ObjectId; createdAt: Date }>()
        .exec(),
    );
    if (!post) {
      throw new NotFoundException('Post not found');
    }
    const isAuthor = viewer !== undefined && post.author.toString() === viewer.toString();
    const ownDraft = isAuthor && post.status === PostStatus.DRAFT;
    const comments = await this.runDb('Could not load the comments', () =>
      this.commentModel
        .find({ post: post._id, isHidden: { $ne: true } })
        .select('author text createdAt')
        .sort({ createdAt: 1, _id: 1 })
        .lean<(Comment & { _id: Types.ObjectId; createdAt: Date })[]>()
        .exec(),
    );
    const users = await this.loadPublicUsers([post.author, ...comments.map((comment) => comment.author)]);
    if (users.get(post.author.toString())?.deactivated) {
      throw new NotFoundException('Post not found');
    }
    // BLG-06: the post page shows Like or Unlike; a guest has not liked anything
    const likedByMe = viewer
      ? (await this.runDb('Could not load the post', () =>
          this.likeModel.exists({ post: post._id, user: viewer }).exec(),
        )) !== null
      : false;
    return {
      id: post._id.toString(),
      title: post.title,
      author: this.toPublicAuthor(users, post.author),
      createdAt: post.createdAt,
      content: post.content,
      tags: post.tags ?? [],
      images: (post.images ?? []).map((image) => image.url),
      likesCount: post.likesCount ?? 0,
      likedByMe,
      comments: comments.map((comment) => ({
        id: comment._id.toString(),
        author: this.toPublicAuthor(users, comment.author),
        text: comment.text,
        createdAt: comment.createdAt,
      })),
      ...(ownDraft ? { status: post.status } : {}),
      ...(isAuthor
        ? { imageItems: (post.images ?? []).map((image) => ({ id: String(image._id), url: image.url })) }
        : {}),
      ...(post.isHidden ? { hidden: true } : {}),
    };
  }

  // One query for all authors on the page (no N+1). Only the display name and status are read,
  // never email, password, phone, role or tokens.
  private async loadPublicUsers(ids: Types.ObjectId[]): Promise<Map<string, PublicUser>> {
    const uniqueIds = [...new Set(ids.map((id) => id.toString()))];
    if (uniqueIds.length === 0) return new Map();
    const users = await this.runDb('Could not load the authors', () =>
      this.userModel
        .find({ _id: { $in: uniqueIds } })
        .select('firstName lastName status')
        .lean<{ _id: Types.ObjectId; firstName?: string; lastName?: string; status?: AccountStatus }[]>()
        .exec(),
    );
    return new Map(
      users.map((user) => [
        user._id.toString(),
        {
          name: this.publicName(user),
          deactivated: user.status === AccountStatus.DEACTIVATED,
        },
      ]),
    );
  }

  // Public display name: first and last name only
  private publicName(user: { firstName?: string; lastName?: string }): string {
    return `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim();
  }

  // ACC-12: deactivated or missing accounts are shown as "Deleted user" without an id
  private toPublicAuthor(users: Map<string, PublicUser>, id: Types.ObjectId): PublicAuthorDto {
    const user = users.get(id.toString());
    return user && !user.deactivated ? { id: id.toString(), name: user.name } : { id: null, name: DELETED_USER };
  }

  // BLG-04, BLG-08: only the author can edit post content and tags.
  async update(userId: string, postId: string, dto: UpdatePostDto): Promise<PostResponseDto> {
    if (!userId || !isValidObjectId(userId)) {
      throw new UnauthorizedException('Not authenticated');
    }
    if (typeof postId !== 'string' || !OBJECT_ID_PATTERN.test(postId)) {
      throw new NotFoundException('Post not found');
    }
    const post = await this.runDb('Could not load the post', () => this.postModel.findById(postId).exec());
    if (!post) {
      throw new NotFoundException('Post not found');
    }
    if (!post.author.equals(userId)) {
      throw new ForbiddenException('You can only edit your own posts');
    }
    if (dto.title !== undefined) post.title = dto.title;
    if (dto.content !== undefined) post.content = dto.content;
    if (dto.status !== undefined) post.status = dto.status;
    if (dto.tags !== undefined) {
      post.tags = normalizeTags(dto.tags);
    }
    const saved = await this.runDb('Could not update the post', () => post.save());
    return this.toResponse(saved);
  }

  // BLG-04: delete dependent records atomically with the author's post.
  async deletePost(userId: string, postId: string): Promise<void> {
    const author = this.toUserObjectId(userId);
    const id = this.managementId(postId, 'Post');
    await this.runDb('Could not delete the post', () =>
      this.postModel.db.transaction(async (session) => {
        const post = await this.postModel.findById(id).session(session).exec();
        if (!post) throw new NotFoundException('Post not found');
        if (!post.author.equals(author)) throw new ForbiddenException('You can only delete your own posts');
        await this.postModel.deleteOne({ _id: id, author }, { session }).exec();
        await this.commentModel.deleteMany({ post: id }, { session }).exec();
        await this.likeModel.deleteMany({ post: id }, { session }).exec();
      }),
    );
  }

  // BLG-07: ownership belongs to the comment author, not the post author.
  async updateComment(userId: string, commentId: string, text: unknown): Promise<CommentResponseDto> {
    const author = this.toUserObjectId(userId);
    const body = this.toCommentText(text);
    const id = this.managementId(commentId, 'Comment');
    const comment = await this.runDb('Could not load the comment', () => this.commentModel.findById(id).exec());
    if (!comment) throw new NotFoundException('Comment not found');
    if (!comment.author.equals(author)) throw new ForbiddenException('You can only edit your own comments');
    const updated = await this.runDb('Could not update the comment', () =>
      this.commentModel.findOneAndUpdate(
        { _id: id, author }, { $set: { text: body } }, { new: true, runValidators: true },
      ).exec(),
    );
    if (!updated) throw new NotFoundException('Comment not found');
    return {
      id: updated._id.toString(), postId: updated.post.toString(),
      author: { id: updated.author.toString() }, text: updated.text,
      createdAt: updated.get('createdAt') as Date,
    };
  }

  // A transaction prevents duplicate deletes or failures from corrupting the count.
  async deleteComment(userId: string, commentId: string): Promise<void> {
    const author = this.toUserObjectId(userId);
    const id = this.managementId(commentId, 'Comment');
    await this.runDb('Could not delete the comment', () =>
      this.commentModel.db.transaction(async (session) => {
        const comment = await this.commentModel.findById(id).session(session).exec();
        if (!comment) throw new NotFoundException('Comment not found');
        if (!comment.author.equals(author)) throw new ForbiddenException('You can only delete your own comments');
        await this.commentModel.deleteOne({ _id: id, author }, { session }).exec();
        await this.postModel.updateOne(
          { _id: comment.post, commentsCount: { $gt: 0 } },
          { $inc: { commentsCount: -1 } }, { session },
        ).exec();
      }),
    );
  }

  private managementId(id: string, entity: string): Types.ObjectId {
    if (typeof id !== 'string' || !OBJECT_ID_PATTERN.test(id)) throw new NotFoundException(`${entity} not found`);
    return new Types.ObjectId(id);
  }

  // BLG-08: clickable tag. Published, non-hidden posts with the tag, newest first, page size 10 (GEN-05).
  async listByTag(tag: string, page = 1): Promise<TagPostsPage> {
    const filter = { ...VISIBLE_POSTS, tags: String(tag).trim().toLowerCase() };
    const [posts, total] = await this.runDb('Could not load the posts', () =>
      Promise.all([
        this.postModel
          .find(filter)
          .select('title author tags status likesCount commentsCount createdAt')
          .sort({ createdAt: -1, _id: -1 })
          .skip(skipFor(page))
          .limit(PAGE_SIZE)
          .lean<(Post & { _id: Types.ObjectId; createdAt: Date })[]>()
          .exec(),
        this.postModel.countDocuments(filter).exec(),
      ]),
    );
    const items = posts.map((post) => ({
      id: post._id.toString(),
      title: post.title,
      author: post.author.toString(),
      tags: post.tags ?? [],
      status: post.status,
      likesCount: post.likesCount ?? 0,
      commentsCount: post.commentsCount ?? 0,
      createdAt: post.createdAt,
    }));
    return paginate(items, total, page);
  }

  // BLG-08: searchable tags. Tags used by published, non-hidden posts whose name contains the search text,
  // most used first, then by name, page size 10 (GEN-05).
  async searchTags(search: string | undefined, page = 1): Promise<TagsPage> {
    const text = typeof search === 'string' ? search.trim().toLowerCase() : '';
    const pipeline: PipelineStage[] = [
      { $match: VISIBLE_POSTS },
      { $unwind: '$tags' },
      ...(text ? [{ $match: { tags: { $regex: escapeRegex(text), $options: 'i' } } }] : []),
      { $group: { _id: '$tags', postsCount: { $sum: 1 } } },
      {
        $facet: {
          items: [{ $sort: { postsCount: -1, _id: 1 } }, { $skip: skipFor(page) }, { $limit: PAGE_SIZE }],
          total: [{ $count: 'count' }],
        },
      },
    ];
    const [result] = await this.runDb('Could not load the tags', () =>
      this.postModel
        .aggregate<{ items: { _id: string; postsCount: number }[]; total: { count: number }[] }>(pipeline)
        .exec(),
    );
    const items = (result?.items ?? []).map((tag) => ({ name: tag._id, postsCount: tag.postsCount }));
    return paginate(items, result?.total[0]?.count ?? 0, page);
  }

  // Map Mongoose validation errors to 400 (GEN-02 shape) and other database failures to 500
  // BLG-06: like a published, visible post at most once.
  // The unique (post, user) index is the real guard, so concurrent requests cannot create two likes.
  async likePost(userId: string, postId: string): Promise<LikeResponseDto> {
    const user = this.toUserObjectId(userId);
    const post = await this.findLikeablePostId(postId);

    try {
      await this.likeModel.create({ post, user });
    } catch (error) {
      if ((error as { code?: number })?.code === DUPLICATE_KEY) {
        throw new ConflictException('You have already liked this post');
      }
      throw new InternalServerErrorException('Could not like the post');
    }

    // Count only after the like was stored; atomic $inc keeps the counter in sync under concurrency
    let updated: { likesCount: number } | null;
    try {
      updated = await this.postModel
        .findOneAndUpdate({ _id: post }, { $inc: { likesCount: 1 } }, { new: true, projection: { likesCount: 1 } })
        .lean<{ likesCount: number }>()
        .exec();
    } catch {
      // The like was stored but not counted: undo it so the counter does not drift
      await this.likeModel.deleteOne({ post, user }).exec().catch(() => undefined);
      throw new InternalServerErrorException('Could not like the post');
    }
    if (!updated) {
      // The post was deleted between the check and the update: do not leave an orphan like behind
      await this.runDb('Could not like the post', () => this.likeModel.deleteOne({ post, user }).exec());
      throw new NotFoundException('Post not found');
    }
    return { liked: true, likesCount: updated.likesCount };
  }

  // BLG-06: remove the logged-in user's like from a published, visible post
  async unlikePost(userId: string, postId: string): Promise<LikeResponseDto> {
    const user = this.toUserObjectId(userId);
    const post = await this.findLikeablePostId(postId);

    const { deletedCount } = await this.runDb('Could not remove the like', () =>
      this.likeModel.deleteOne({ post, user }).exec(),
    );
    if (deletedCount === 0) {
      throw new NotFoundException('You have not liked this post');
    }

    // Decrement only after a like was really removed, and never below 0
    let updated: { likesCount: number } | null;
    try {
      updated = await this.postModel
        .findOneAndUpdate(
          { _id: post, likesCount: { $gt: 0 } },
          { $inc: { likesCount: -1 } },
          { new: true, projection: { likesCount: 1 } },
        )
        .lean<{ likesCount: number }>()
        .exec();
    } catch {
      // The like was removed but the count was not: restore the like so the counter does not drift
      await this.likeModel.create({ post, user }).catch(() => undefined);
      throw new InternalServerErrorException('Could not remove the like');
    }
    return { liked: false, likesCount: updated?.likesCount ?? 0 };
  }

  // BLG-05: comment on a published, non-hidden post. Order of checks: 401 (user), 400 (text), 404 (post).
  async addComment(userId: string, postId: string, text: unknown): Promise<CommentResponseDto> {
    const author = this.toUserObjectId(userId);
    const body = this.toCommentText(text);
    const post = await this.findLikeablePostId(postId);

    const comment = await this.runDb('Could not add the comment', () =>
      this.commentModel.create({ post, author, text: body }),
    );

    // Count only after the comment was stored; atomic $inc keeps the counter in sync under concurrency
    try {
      const { matchedCount } = await this.postModel.updateOne({ _id: post }, { $inc: { commentsCount: 1 } }).exec();
      if (matchedCount === 0) {
        throw new NotFoundException('Post not found');
      }
    } catch (error) {
      // The comment was stored but not counted (or the post was just deleted): undo it so nothing drifts
      await this.commentModel.deleteOne({ _id: comment._id }).exec().catch(() => undefined);
      if (error instanceof HttpException) throw error;
      throw new InternalServerErrorException('Could not add the comment');
    }

    return {
      id: comment._id.toString(),
      postId: post.toString(),
      author: { id: author.toString() },
      text: comment.text,
      createdAt: comment.get('createdAt') as Date,
    };
  }

  // BLG-10: the author attaches one image to their own post (draft or published).
  // GEN-08: the shared UploadsService checks the file (JPG/PNG, max 5 MB) and stores it; at most 5 images per post.
  async addImage(
    userId: string,
    postId: string,
    file: UploadedImage | undefined,
  ): Promise<AttachedImageResponseDto> {
    const post = await this.findOwnPost(userId, postId, 'You can only add images to your own posts');
    const max = MAX_IMAGES[ImageCategory.POST];

    // Rejects a missing file, an invalid file or a full post before anything is stored
    const [url] = await this.runDb('Could not store the image', () =>
      this.uploads.saveForOwner(
        file ? [file] : undefined,
        ImageCategory.POST,
        post.images.map((image) => image.url),
      ),
    );

    const imageId = new Types.ObjectId();
    try {
      // Atomic: push only while the post still has fewer than 5 images, so concurrent uploads cannot exceed it
      const updated = await this.runDb('Could not add the image', () =>
        this.postModel
          .findOneAndUpdate(
            { _id: post._id, [`images.${max - 1}`]: { $exists: false } },
            { $push: { images: { _id: imageId, url } } },
            { new: true, projection: { _id: 1 } },
          )
          .lean()
          .exec(),
      );
      if (!updated) {
        const exists = await this.runDb('Could not add the image', () =>
          this.postModel.exists({ _id: post._id }).exec(),
        );
        throw exists
          ? new BadRequestException(`A post can have at most ${max} images`)
          : new NotFoundException('Post not found');
      }
    } catch (error) {
      // The file was stored but no reference was saved: delete it so no orphan file remains
      await this.uploads.deleteByUrl(url).catch(() => undefined);
      throw error;
    }

    return { id: imageId.toString(), url, postId: post._id.toString() };
  }

  // BLG-10: the author removes an image from their own post; the stored file is deleted too
  async removeImage(userId: string, postId: string, imageId: string): Promise<RemovedImageResponseDto> {
    if (typeof imageId !== 'string' || !OBJECT_ID_PATTERN.test(imageId)) {
      throw new NotFoundException('Image not found');
    }
    const post = await this.findOwnPost(userId, postId, 'You can only remove images from your own posts');
    const image = post.images.find((item) => item._id.equals(imageId));
    if (!image) {
      throw new NotFoundException('Image not found');
    }

    // Atomic $pull; matches nothing if a concurrent request already removed this image
    const updated = await this.runDb('Could not remove the image', () =>
      this.postModel
        .findOneAndUpdate(
          { _id: post._id, 'images._id': image._id },
          { $pull: { images: { _id: image._id } } },
          { new: true, projection: { images: 1 } },
        )
        .lean<{ images: PostImage[] }>()
        .exec(),
    );
    if (!updated) {
      throw new NotFoundException('Image not found');
    }

    if (this.uploads.isStoredUrl(ImageCategory.POST, image.url)) {
      try {
        await this.uploads.deleteByUrl(image.url);
      } catch {
        // The file could not be deleted: restore the reference so the file does not become an orphan
        const max = MAX_IMAGES[ImageCategory.POST];
        await this.postModel
          .updateOne({ _id: post._id, [`images.${max - 1}`]: { $exists: false } }, { $push: { images: image } })
          .exec()
          .catch(() => undefined);
        throw new InternalServerErrorException('Could not remove the image');
      }
    }

    return {
      message: 'Image removed',
      images: updated.images.map((item) => ({ id: item._id.toString(), url: item.url })),
    };
  }

  // BLG-10: load a post for an author-only change. 401 bad user, 404 invalid id or missing post, 403 not the author.
  private async findOwnPost(
    userId: string,
    postId: string,
    forbiddenMessage: string,
  ): Promise<{ _id: Types.ObjectId; author: Types.ObjectId; images: PostImage[] }> {
    const user = this.toUserObjectId(userId);
    if (typeof postId !== 'string' || !OBJECT_ID_PATTERN.test(postId)) {
      throw new NotFoundException('Post not found');
    }
    const post = await this.runDb('Could not load the post', () =>
      this.postModel
        .findById(postId)
        .select('author images')
        .lean<{ _id: Types.ObjectId; author: Types.ObjectId; images: PostImage[] }>()
        .exec(),
    );
    if (!post) {
      throw new NotFoundException('Post not found');
    }
    if (!post.author.equals(user)) {
      throw new ForbiddenException(forbiddenMessage);
    }
    return { ...post, images: post.images ?? [] };
  }

  // BLG-05: service-level check that never assumes the text is a string (same rules as CreateCommentDto)
  private toCommentText(value: unknown): string {
    const error = commentTextError(value);
    if (error) {
      throw new BadRequestException({ message: 'Validation failed', errors: { text: [error] } });
    }
    return (value as string).trim();
  }

  private toUserObjectId(userId: string): Types.ObjectId {
    if (!userId || !isValidObjectId(userId)) {
      throw new UnauthorizedException('Not authenticated');
    }
    return new Types.ObjectId(userId);
  }

  // 404 for an invalid id, a missing post, a draft or a hidden post (BLG-06 only applies to visible posts)
  private async findLikeablePostId(postId: string): Promise<Types.ObjectId> {
    // Strict check: Mongoose's isValidObjectId also accepts any 12-character string
    if (typeof postId !== 'string' || !OBJECT_ID_PATTERN.test(postId)) {
      throw new NotFoundException('Post not found');
    }
    const post = await this.runDb('Could not load the post', () =>
      this.postModel
        .findOne({ _id: new Types.ObjectId(postId), status: PostStatus.PUBLISHED, isHidden: { $ne: true } })
        .select('_id')
        .lean<{ _id: Types.ObjectId }>()
        .exec(),
    );
    if (!post) {
      throw new NotFoundException('Post not found');
    }
    return post._id;
  }

  // Map unexpected database failures to a clean 500 instead of leaking driver errors
  private async runDb<T>(message: string, operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof HttpException) throw error;
      if (error instanceof MongooseError.ValidationError) {
        const errors: Record<string, string[]> = {};
        for (const [field, fieldError] of Object.entries(error.errors)) {
          (errors[field] ??= []).push(fieldError.message);
        }
        throw new BadRequestException({ message: 'Validation failed', errors });
      }
      if (error instanceof MongooseError.CastError) {
        throw new BadRequestException({ message: 'Validation failed', errors: { [error.path]: ['Invalid value'] } });
      }
      throw new InternalServerErrorException(message);
    }
  }

  private toResponse(post: PostDocument): PostResponseDto {
    const { createdAt, updatedAt } = post as PostDocument & { createdAt: Date; updatedAt: Date };
    return {
      id: post._id.toString(),
      title: post.title,
      content: post.content,
      status: post.status,
      tags: post.tags,
      images: post.images.map((image) => ({ id: String(image._id), url: image.url })),
      author: post.author.toString(),
      likesCount: post.likesCount,
      commentsCount: post.commentsCount,
      createdAt,
      updatedAt,
    };
  }
}