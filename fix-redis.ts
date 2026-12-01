import Redis from 'ioredis';

import 'dotenv/config';

const redisUrl = process.env.REDIS_URL;
if (!redisUrl) {
  console.error('REDIS_URL is missing in .env');
  process.exit(1);
}

async function checkRedis() {
  const redis = new Redis(redisUrl);
  try {
    const memoryInfo = await redis.info('memory');
    console.log("Redis Memory Info snippet:");
    console.log(memoryInfo.split('\n').filter(l => l.includes('maxmemory')).join('\n'));
    process.exit(0);
  } catch (err: any) {
    console.error("Error:", err.message);
    process.exit(1);
  }
}

checkRedis();
