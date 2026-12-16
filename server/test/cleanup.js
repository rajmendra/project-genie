import mongoose from 'mongoose';
export async function cleanupTestDatabase(name) {
  if (mongoose.connection.name !== name || !/^genie_(members_test_|ops_test_|finance_test_|workspace_|ops_ui_|finance_ui_|workspace_ui_)/.test(name)) throw new Error('Refusing to clean a non-test database.');
  await Promise.allSettled(Object.values(mongoose.models).map((model) => model.init()));
  for (const collection of await mongoose.connection.db.listCollections({}, { nameOnly: true }).toArray()) {
    try { await mongoose.connection.db.collection(collection.name).drop(); } catch (error) { if (error.code !== 26) throw error; }
  }
}
