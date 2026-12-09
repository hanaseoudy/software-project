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

// GEN-10: hidden content is visible only to its author and admins.
// BLG-10: the author gets the image ids, so the edit page can remove images the post already has.
describe('BlogService.getPublished: hidden posts (GEN-10) and image ids (BLG-10)', () => {
  const postId = new Types.ObjectId();
  const authorId = new Types.ObjectId();
  const otherId = new Types.ObjectId();
  const adminId = new Types.ObjectId();
  const imageId = new Types.ObjectId();
  const exec = <T>(value: T) => ({ exec: jest.fn().mockResolvedValue(value) });
  const chain = <T>(value: T) => {
    const query: Record<string, jest.Mock> = {};
    for (const name of ['select', 'sort']) query[name] = jest.fn(() => query);
    query.lean = jest.fn(() => exec(value));
    return query;
  };
  let postModel: { findOne: jest.Mock };
  let service: BlogService;

  async function build(isHidden: boolean) {
    postModel = {
      findOne: jest.fn(() =>
        chain({
          _id: postId,
          title: 'Luxor',
          author: authorId,
          content: 'Body',
          tags: [],
          images: [{ _id: imageId, url: '/api/uploads/post/a.jpg' }],
          likesCount: 0,
          createdAt: new Date(),
          status: PostStatus.PUBLISHED,
          isHidden,
        }),
      ),
    };
    const module = await Test.createTestingModule({
      providers: [
        BlogService,
        { provide: getModelToken(Post.name), useValue: postModel },
        { provide: getModelToken(Like.name), useValue: { exists: jest.fn(() => exec(null)) } },
        { provide: getModelToken(Comment.name), useValue: { find: jest.fn(() => chain([])) } },
        { provide: getModelToken(User.name), useValue: { find: jest.fn(() => chain([{ _id: authorId, firstName: 'Mona', lastName: 'Adel' }])) } },
        { provide: UploadsService, useValue: {} },
        { provide: getModelToken(Itinerary.name), useValue: {} },
      ],
    }).compile();
    service = module.get(BlogService);
  }

  const filter = () => postModel.findOne.mock.calls[0][0];

  it('GEN-10: a guest only gets published posts that are not hidden', async () => {
    await build(false);
    await service.getPublished(postId.toString());
    expect(filter()).toEqual({ _id: postId, status: PostStatus.PUBLISHED, isHidden: { $ne: true } });
  });

  it('GEN-10: another user cannot open a hidden post (only visible posts or their own)', async () => {
    await build(false);
    await service.getPublished(postId.toString(), otherId.toString());
    expect(filter().$or).toEqual([{ status: PostStatus.PUBLISHED, isHidden: { $ne: true } }, { author: otherId }]);
  });

  it('GEN-10: the author gets their own hidden post, marked hidden, with the image ids (BLG-10)', async () => {
    await build(true);
    const post = await service.getPublished(postId.toString(), authorId.toString());
    expect(filter().$or).toContainEqual({ author: authorId });
    expect(post.hidden).toBe(true);
    expect(post.imageItems).toEqual([{ id: imageId.toString(), url: '/api/uploads/post/a.jpg' }]);
  });

  it('GEN-10: an admin gets any hidden published post, marked hidden, without the image ids', async () => {
    await build(true);
    const post = await service.getPublished(postId.toString(), adminId.toString(), true);
    expect(filter().$or).toContainEqual({ status: PostStatus.PUBLISHED });
    expect(post.hidden).toBe(true);
    expect(post).not.toHaveProperty('imageItems');
  });

  it('a visible post is not marked hidden, and only the author gets the image ids (BLG-10)', async () => {
    await build(false);
    const reader = await service.getPublished(postId.toString(), otherId.toString());
    expect(reader).not.toHaveProperty('hidden');
    expect(reader).not.toHaveProperty('imageItems');
    expect(reader.images).toEqual(['/api/uploads/post/a.jpg']);
  });
});
