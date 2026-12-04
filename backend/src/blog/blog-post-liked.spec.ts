import { Test } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { BlogService } from './blog.service';
import { Post, PostStatus } from './schemas/post.schema';
import { Like } from './schemas/like.schema';
import { Comment } from './schemas/comment.schema';
import { User } from '../users/schemas/user.schema';
import { Itinerary } from '../itineraries/schemas/itinerary.schema';
import { UploadsService } from '../uploads/uploads.service';

// BLG-06 (TASK-218): GET /api/posts/:id tells the post page whether the logged-in user has
// liked the post, so it can show Like or Unlike. Guests have not liked anything.
describe('BlogService.getPublished likedByMe (BLG-06)', () => {
  const postId = new Types.ObjectId();
  const authorId = new Types.ObjectId();
  const viewerId = new Types.ObjectId();
  const exec = <T>(value: T) => ({ exec: jest.fn().mockResolvedValue(value) });
  const chain = <T>(value: T) => {
    const query: Record<string, jest.Mock> = {};
    for (const name of ['select', 'sort']) query[name] = jest.fn(() => query);
    query.lean = jest.fn(() => exec(value));
    return query;
  };
  let likeModel: { exists: jest.Mock };
  let service: BlogService;

  async function build(liked: boolean) {
    likeModel = { exists: jest.fn(() => exec(liked ? { _id: new Types.ObjectId() } : null)) };
    const postModel = {
      findOne: jest.fn(() =>
        chain({ _id: postId, title: 'Luxor', author: authorId, content: 'Body', tags: [], images: [], likesCount: 4, createdAt: new Date(), status: PostStatus.PUBLISHED }),
      ),
    };
    const commentModel = { find: jest.fn(() => chain([])) };
    const userModel = { find: jest.fn(() => chain([{ _id: authorId, firstName: 'Mona', lastName: 'Adel' }])) };
    const module = await Test.createTestingModule({
      providers: [
        BlogService,
        { provide: getModelToken(Post.name), useValue: postModel },
        { provide: getModelToken(Like.name), useValue: likeModel },
        { provide: getModelToken(Comment.name), useValue: commentModel },
        { provide: getModelToken(User.name), useValue: userModel },
        { provide: UploadsService, useValue: {} },
        { provide: getModelToken(Itinerary.name), useValue: {} },
      ],
    }).compile();
    service = module.get(BlogService);
  }

  it('BLG-06: true when the logged-in user has liked the post (one lookup scoped to that user)', async () => {
    await build(true);
    const post = await service.getPublished(postId.toString(), viewerId.toString());
    expect(post.likedByMe).toBe(true);
    expect(post.likesCount).toBe(4);
    expect(likeModel.exists).toHaveBeenCalledTimes(1);
    expect(likeModel.exists).toHaveBeenCalledWith({ post: postId, user: viewerId });
  });

  it('BLG-06: false when the logged-in user has not liked it', async () => {
    await build(false);
    const post = await service.getPublished(postId.toString(), viewerId.toString());
    expect(post.likedByMe).toBe(false);
  });

  it('BLG-06: false for a guest, without looking up likes', async () => {
    await build(true);
    const post = await service.getPublished(postId.toString());
    expect(post.likedByMe).toBe(false);
    expect(likeModel.exists).not.toHaveBeenCalled();
  });
});
