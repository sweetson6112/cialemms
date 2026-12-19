import * as dotenv from 'dotenv';
dotenv.config();
import { seedDatabase } from './seedData.ts';

seedDatabase()
  .then((res) => {
    console.log('Seed result:', res);
    process.exit(0);
  })
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
