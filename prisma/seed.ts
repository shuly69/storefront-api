import { PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding database...');

  const passwordHash = await bcrypt.hash('Password123!', 10);

  const admin = await prisma.user.upsert({
    where: { email: 'admin@storefront.dev' },
    update: {},
    create: {
      email: 'admin@storefront.dev',
      name: 'Store Admin',
      role: Role.ADMIN,
      passwordHash,
    },
  });

  const customer = await prisma.user.upsert({
    where: { email: 'customer@storefront.dev' },
    update: {},
    create: {
      email: 'customer@storefront.dev',
      name: 'Jane Customer',
      role: Role.CUSTOMER,
      passwordHash,
    },
  });

  const categories = [
    { name: 'Coffee', slug: 'coffee', description: 'Whole bean and ground coffee.' },
    { name: 'Tea', slug: 'tea', description: 'Loose leaf and bagged teas.' },
    { name: 'Accessories', slug: 'accessories', description: 'Brewing gear and mugs.' },
  ];

  const categoryBySlug: Record<string, string> = {};
  for (const c of categories) {
    const created = await prisma.category.upsert({
      where: { slug: c.slug },
      update: { name: c.name, description: c.description },
      create: c,
    });
    categoryBySlug[c.slug] = created.id;
  }

  const products = [
    {
      sku: 'COF-ETH-250',
      name: 'Ethiopia Yirgacheffe 250g',
      slug: 'ethiopia-yirgacheffe-250g',
      description: 'Bright, floral single-origin coffee.',
      priceCents: 1290,
      stock: 40,
      categorySlug: 'coffee',
    },
    {
      sku: 'COF-COL-250',
      name: 'Colombia Supremo 250g',
      slug: 'colombia-supremo-250g',
      description: 'Balanced, chocolatey everyday coffee.',
      priceCents: 1090,
      stock: 60,
      categorySlug: 'coffee',
    },
    {
      sku: 'TEA-EAR-100',
      name: 'Earl Grey 100g',
      slug: 'earl-grey-100g',
      description: 'Black tea scented with bergamot.',
      priceCents: 790,
      stock: 25,
      categorySlug: 'tea',
    },
    {
      sku: 'ACC-MUG-350',
      name: 'Ceramic Mug 350ml',
      slug: 'ceramic-mug-350ml',
      description: 'Matte-glazed stoneware mug.',
      priceCents: 1490,
      stock: 15,
      categorySlug: 'accessories',
    },
    {
      sku: 'ACC-GRD-01',
      name: 'Hand Grinder',
      slug: 'hand-grinder',
      description: 'Adjustable conical burr hand grinder.',
      priceCents: 3990,
      stock: 8,
      categorySlug: 'accessories',
    },
  ];

  for (const p of products) {
    const { categorySlug, ...data } = p;
    await prisma.product.upsert({
      where: { sku: p.sku },
      update: { ...data, categoryId: categoryBySlug[categorySlug] },
      create: { ...data, categoryId: categoryBySlug[categorySlug] },
    });
  }

  console.log('Seed complete.');
  console.log(`  Admin:    ${admin.email} / Password123!`);
  console.log(`  Customer: ${customer.email} / Password123!`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => {
    void prisma.$disconnect();
  });
