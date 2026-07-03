import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaExceptionFilter } from '../src/common/filters/prisma-exception.filter';

/**
 * End-to-end smoke test covering the public catalogue and the auth flow.
 * Requires a running database (`docker compose up -d` + `npm run prisma:deploy`
 * + `npm run db:seed`).
 */
describe('Storefront API (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    app.useGlobalFilters(new PrismaExceptionFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/health -> ok', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/health')
      .expect(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('up');
  });

  it('GET /api/products -> paginated envelope', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/products?limit=2')
      .expect(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.meta).toMatchObject({ page: 1, limit: 2 });
  });

  it('rejects an invalid registration payload', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: 'not-an-email', name: 'x', password: 'short' })
      .expect(400);
  });

  it('registers, logs in and reads the profile', async () => {
    const email = `e2e-${Date.now()}@example.com`;
    const password = 'Password123!';

    const register = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email, name: 'E2E User', password })
      .expect(201);
    expect(register.body.accessToken).toBeDefined();

    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password })
      .expect(200);
    const token = login.body.accessToken as string;

    const me = await request(app.getHttpServer())
      .get('/api/users/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(me.body.email).toBe(email);
    expect(me.body.role).toBe('CUSTOMER');
  });

  it('blocks product creation without a token', async () => {
    await request(app.getHttpServer())
      .post('/api/products')
      .send({})
      .expect(401);
  });
});
