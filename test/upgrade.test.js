import assert from 'node:assert/strict';
import { it } from 'node:test';
import mongoose from 'mongoose';
import { connectDb, disconnectDb } from '../src/config/db.js';

it('khởi động được trên database do bản cũ tạo ra', async () => {
  const uri = `${process.env.TEST_MONGODB_SERVER ?? 'mongodb://127.0.0.1:27017'}/naruto_offline_test_up_${process.pid}`;
  const old = await mongoose.createConnection(uri).asPromise();
  await old.collection('characters').createIndex({ owner: 1 });
  await old.close();
  try {
    await connectDb(uri);
    const indexes = await mongoose.connection.collection('characters').indexes();
    assert.equal(indexes.find((i) => i.name === 'owner_1').unique, true);
    assert.ok((await mongoose.connection.collection('users').indexes()).find((i) => i.name === 'username_1').unique);
  } finally {
    await mongoose.connection.dropDatabase();
    await disconnectDb();
  }
});
