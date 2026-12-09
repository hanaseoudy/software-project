import { Test, TestingModule } from '@nestjs/testing';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import type { AuthenticatedRequest } from '../common/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../common/guards/optional-jwt-auth.guard';
import { BlogController } from './blog.controller';
import { BlogService } from './blog.service';

describe('BlogController', () => {
  let controller: BlogController;
  const blogService = { create: jest.fn(), listMine: jest.fn(), getPublished: jest.fn() };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [BlogController],
      providers: [{ provide: BlogService, useValue: blogService }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(OptionalJwtAuthGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<BlogController>(BlogController);
  });

  it('passes the logged-in user id as the author (BLG-01)', async () => {
    const dto = { title: 'Luxor', content: 'Body' };
    const req = { user: { sub: 'user-1', role: 'user' } } as AuthenticatedRequest;

    await controller.create(req, dto);

    expect(blogService.create).toHaveBeenCalledWith('user-1', dto);
  });

  it('lists posts for the logged-in user only (BLG-03)', async () => {
    const req = { user: { sub: 'user-1', role: 'user' } } as AuthenticatedRequest;

    await controller.listMine(req, { page: 3 });

    expect(blogService.listMine).toHaveBeenCalledWith('user-1', 3);
  });

  it('tells the service whether the viewer is an admin, from the verified token (GEN-10)', async () => {
    await controller.findOne({ user: { sub: 'admin-1', role: 'admin' } } as AuthenticatedRequest, 'post-1');
    expect(blogService.getPublished).toHaveBeenLastCalledWith('post-1', 'admin-1', true);

    await controller.findOne({ user: { sub: 'user-1', role: 'user' } } as AuthenticatedRequest, 'post-1');
    expect(blogService.getPublished).toHaveBeenLastCalledWith('post-1', 'user-1', false);

    await controller.findOne({} as AuthenticatedRequest, 'post-1');
    expect(blogService.getPublished).toHaveBeenLastCalledWith('post-1', undefined, false);
  });
});