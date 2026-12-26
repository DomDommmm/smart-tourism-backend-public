require('dotenv').config();
const mongoose = require('mongoose');
const Place = require('./src/models/place.model');

async function fix() {
  await mongoose.connect(process.env.MONGO_URI);
  console.log('Connected. Rebuilding indexes...');
  await Place.syncIndexes();
  console.log('Indexes rebuilt!');
  process.exit(0);
}
fix();
