require("dotenv").config();

const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");

const connectDB = require("../config/db");
const CommunityPost = require("../models/communityPost.model");
const User = require("../models/user.model");

const DUMMY_USERS = [
  {
    name: "Hệ thống",
    email: "community.system@smartplace.local",
    avatarUrl: "https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&q=80&w=160"
  },
  {
    name: "Linh Tran",
    email: "community.linh@smartplace.local",
    avatarUrl: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&q=80&w=160"
  },
  {
    name: "Minh Pham",
    email: "community.minh@smartplace.local",
    avatarUrl: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&q=80&w=160"
  },
  {
    name: "An Nguyen",
    email: "community.an@smartplace.local",
    avatarUrl: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=160"
  }
];

const SAMPLE_POSTS = [
  {
    authorEmail: "community.linh@smartplace.local",
    caption: "Morning walk in District 1 is quite cool. The old apartment cafes are quiet and shady. #saigon #district1 #coffee",
    hashtags: ["saigon", "district1", "coffee"],
    images: [
      "https://images.unsplash.com/photo-1583417319070-4a69db38a482?auto=format&fit=crop&q=80&w=1200",
      "https://images.unsplash.com/photo-1528127269322-539801943592?auto=format&fit=crop&q=80&w=1200"
    ]
  },
  {
    authorEmail: "community.minh@smartplace.local",
    caption: "Just found a hidden gem right at the corner of a quiet street. Great shelter for stormy Saigon afternoons. Everyone should try it! #hidden_gem #rain_safe #saigon",
    hashtags: ["hidden_gem", "rain_safe", "saigon"],
    images: [
      "https://images.unsplash.com/photo-1559592413-7cec4d0cae2b?auto=format&fit=crop&q=80&w=1200"
    ]
  },
  {
    authorEmail: "community.an@smartplace.local",
    caption: "Escaping the heat at Ben Thanh market, there are some cafes with strong wifi perfect for working. Quiet space away from the street noise. #benthanh #coffee #hidden_gem",
    hashtags: ["benthanh", "coffee", "hidden_gem"],
    images: [
      "https://images.unsplash.com/photo-1554118811-1e0d58224f24?auto=format&fit=crop&q=80&w=1200",
      "https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?auto=format&fit=crop&q=80&w=1200",
      "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&q=80&w=1200"
    ]
  },
  {
    authorEmail: "community.system@smartplace.local",
    caption: "Community feature is ready! Everyone can share photos, review places, or update the weather quickly here. #travelnotes #saigon",
    hashtags: ["travelnotes", "saigon"],
    images: []
  },
  {
    authorEmail: "community.linh@smartplace.local",
    caption: "Today's District 1 walking route: Independence Palace -> Notre Dame Cathedral -> Post Office. Perfect if it doesn't rain heavily. Remember to bring an umbrella! #district1 #saigon #walking",
    hashtags: ["district1", "saigon", "walking"],
    images: [
      "https://images.unsplash.com/photo-1505968409348-bd000797c92e?auto=format&fit=crop&q=80&w=1200"
    ]
  },
  {
    authorEmail: "community.minh@smartplace.local",
    caption: "Does anyone know any 24/7 cafe in District 2 that is safe during the rainy season? Please share some reviews. #coffee #district2 #rain_safe",
    hashtags: ["coffee", "district2", "rain_safe"],
    images: []
  }
];

const cleanupOldCommunityCollections = async () => {
  const collections = await mongoose.connection.db.listCollections().toArray();
  const collectionNames = new Set(collections.map((collection) => collection.name));

  for (const collectionName of ["communityquestions", "communityevents"]) {
    if (collectionNames.has(collectionName)) {
      await mongoose.connection.db.collection(collectionName).deleteMany({});
      console.log(`Cleaned old collection: ${collectionName}`);
    }
  }
};

const ensureDummyUsers = async () => {
  const passwordHash = await bcrypt.hash("community-seed-only", 10);
  const usersByEmail = new Map();

  for (const userData of DUMMY_USERS) {
    const user = await User.findOneAndUpdate(
      { email: userData.email },
      {
        $setOnInsert: {
          ...userData,
          passwordHash,
          role: "user",
          isActive: true
        }
      },
      { new: true, upsert: true }
    );

    usersByEmail.set(user.email, user);
  }

  return usersByEmail;
};

const seedCommunityPosts = async (usersByEmail) => {
  await CommunityPost.deleteMany({});
  console.log("Cleared existing community posts.");

  const users = Array.from(usersByEmail.values());
  const systemUser = usersByEmail.get("community.system@smartplace.local");
  const docs = SAMPLE_POSTS.map((post, index) => {
    const author = usersByEmail.get(post.authorEmail) || systemUser;
    const firstCommenter = users[(index + 1) % users.length];
    const secondCommenter = users[(index + 2) % users.length];
    const firstCommentId = new mongoose.Types.ObjectId();

    return {
      author: author._id,
      caption: post.caption,
      hashtags: post.hashtags,
      images: post.images,
      likes: users
        .filter((user) => user._id.toString() !== author._id.toString())
        .slice(0, 2)
        .map((user) => user._id),
      comments: [
        {
          _id: firstCommentId,
          user: firstCommenter._id,
          content: "Saved this for my next route. The weather note is useful.",
          likes: [author._id],
          createdAt: new Date(Date.now() - (index + 2) * 60 * 60 * 1000)
        },
        {
          user: secondCommenter._id,
          content: "Adding this to my weekend plan.",
          parentId: firstCommentId,
          replyToUser: firstCommenter._id,
          likes: [],
          createdAt: new Date(Date.now() - (index + 1) * 60 * 60 * 1000)
        }
      ],
      createdAt: new Date(Date.now() - index * 24 * 60 * 60 * 1000),
      updatedAt: new Date(Date.now() - index * 24 * 60 * 60 * 1000)
    };
  });

  await CommunityPost.insertMany(docs);
  console.log(`Seeded ${docs.length} community posts.`);
};

const run = async () => {
  await connectDB();
  if (mongoose.connection.readyState !== 1) {
    throw new Error("MongoDB connection is not available");
  }

  await cleanupOldCommunityCollections();
  const usersByEmail = await ensureDummyUsers();
  await seedCommunityPosts(usersByEmail);
  await mongoose.disconnect();
};

run().catch(async (error) => {
  console.error("Community seed failed:", error);
  await mongoose.disconnect();
  process.exit(1);
});
