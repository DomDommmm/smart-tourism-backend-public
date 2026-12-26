const crypto = require("crypto");
const mongoose = require("mongoose");

const Group = require("../../models/group.model");
const Message = require("../../models/message.model");
const Notification = require("../../models/notification.model");
const Place = require("../../models/place.model");

const INVITE_CODE_PREFIX = "GRP";
const MAX_CODE_GENERATION_ATTEMPTS = 10;

const ROLE = {
  OWNER: "Owner",
  HOST: "Host",
  MEMBER: "Member"
};

const ROLE_GROUP_LIMITS = {
  user: { join: 3, create: 0 },
  plus: { join: 20, create: 0 },
  premium: { join: Infinity, create: 5 },
  admin: { join: Infinity, create: Infinity }
};

const createError = (status, message) => {
  const error = new Error(message);
  error.status = status;
  return error;
};

const ensureValidObjectId = (value, fieldName = "id") => {
  if (!mongoose.isValidObjectId(value)) {
    throw createError(400, `${fieldName} format không hợp lệ`);
  }
};

const idsEqual = (left, right) => {
  if (!left || !right) return false;
  return left.toString() === right.toString();
};

const uniqueParticipantIds = (group) => (
  [...new Set(getParticipants(group).map((entry) => entry.participant.userId.toString()))]
);

const createGroupNotifications = async (group, actorId, buildNotification) => {
  const recipientIds = uniqueParticipantIds(group).filter((userId) => !idsEqual(userId, actorId));
  if (recipientIds.length === 0) return 0;

  const notifications = recipientIds.map((userId) => ({
    userId,
    ...buildNotification(userId)
  }));

  try {
    await Notification.insertMany(notifications, { ordered: false });
    return notifications.length;
  } catch (error) {
    console.error("Failed to create group notifications:", error.message);
    return 0;
  }
};

const createNotificationSafely = async (payload) => {
  try {
    await Notification.create(payload);
    return true;
  } catch (error) {
    console.error("Failed to create group notification:", error.message);
    return false;
  }
};

const normalizeShareUrl = (value, placeId) => {
  if (typeof value !== "string") return `/place/${placeId}`;

  const url = value.trim();
  if (!url || url.length > 1000) return `/place/${placeId}`;
  if (url.startsWith("/")) return url;

  try {
    const parsedUrl = new URL(url);
    if (["http:", "https:"].includes(parsedUrl.protocol)) return url;
  } catch (_error) {
    return `/place/${placeId}`;
  }

  return `/place/${placeId}`;
};

const buildParticipant = (user) => ({
  userId: user._id,
  name: user.name || "",
  location: {
    lat: null,
    lng: null,
    updatedAt: null
  },
  accuracy: null,
  battery: null,
  isGhost: false,
  lastSeen: null,
  joinedAt: new Date()
});

const getRoleGroupLimits = (role = "user") => ROLE_GROUP_LIMITS[role] || ROLE_GROUP_LIMITS.user;

const formatLimit = (limit) => (Number.isFinite(limit) ? limit : "không giới hạn");

const countCreatedGroups = (userId) => (
  Group.countDocuments({
    status: "Live",
    "owner.userId": userId
  })
);

const countJoinedGroups = (userId) => (
  Group.countDocuments({
    status: "Live",
    $or: [
      { "owner.userId": userId },
      { "hostMembers.userId": userId },
      { "groupMembers.userId": userId }
    ]
  })
);

const assertCanCreateGroup = async (user) => {
  const limits = getRoleGroupLimits(user.role);
  if (limits.create === 0) {
    throw createError(403, "Gói hiện tại không hỗ trợ tạo group. Vui lòng nâng cấp Premium để tạo group");
  }

  if (!Number.isFinite(limits.create)) return;

  const createdCount = await countCreatedGroups(user._id);
  if (createdCount >= limits.create) {
    throw createError(403, `Gói ${user.role} chỉ được tạo tối đa ${formatLimit(limits.create)} group`);
  }
};

const assertCanJoinGroup = async (user) => {
  const limits = getRoleGroupLimits(user.role);
  if (!Number.isFinite(limits.join)) return;

  const joinedCount = await countJoinedGroups(user._id);
  if (joinedCount >= limits.join) {
    throw createError(403, `Gói ${user.role} chỉ được tham gia tối đa ${formatLimit(limits.join)} group`);
  }
};

const getParticipants = (group) => {
  const participants = [];

  if (group.owner?.userId) {
    participants.push({
      role: ROLE.OWNER,
      bucket: "owner",
      participant: group.owner
    });
  }

  for (const participant of group.hostMembers || []) {
    participants.push({
      role: ROLE.HOST,
      bucket: "hostMembers",
      participant
    });
  }

  for (const participant of group.groupMembers || []) {
    participants.push({
      role: ROLE.MEMBER,
      bucket: "groupMembers",
      participant
    });
  }

  return participants;
};

const findParticipant = (group, userId) => {
  return getParticipants(group).find((entry) => idsEqual(entry.participant.userId, userId)) || null;
};

const getParticipantRole = (group, userId) => {
  return findParticipant(group, userId)?.role || null;
};

const isParticipant = (group, userId) => getParticipantRole(group, userId) !== null;
const isOwner = (group, userId) => getParticipantRole(group, userId) === ROLE.OWNER;
const isHost = (group, userId) => getParticipantRole(group, userId) === ROLE.HOST;
const isManager = (group, userId) => {
  const role = getParticipantRole(group, userId);
  return role === ROLE.OWNER || role === ROLE.HOST;
};

const assertParticipant = (group, userId) => {
  if (!isParticipant(group, userId)) {
    throw createError(403, "Bạn không phải thành viên của nhóm này");
  }
};

const assertOwner = (group, userId) => {
  if (!isOwner(group, userId)) {
    throw createError(403, "Chỉ Owner của nhóm mới được thực hiện thao tác này");
  }
};

const assertManager = (group, userId) => {
  if (!isManager(group, userId)) {
    throw createError(403, "Chỉ Owner hoặc Host của nhóm mới được thực hiện thao tác này");
  }
};

const getGroupByIdLean = async (groupId) => {
  ensureValidObjectId(groupId, "groupId");

  const group = await Group.findById(groupId).lean();
  if (!group) {
    throw createError(404, "Group không tồn tại");
  }

  return group;
};

const buildGroupNotFoundOrForbiddenError = async (groupId, userId, assertion = assertManager) => {
  const group = await getGroupByIdLean(groupId);
  assertion(group, userId);
  return group;
};

const generateInviteCode = () => {
  const randomPart = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `${INVITE_CODE_PREFIX}-${randomPart}`;
};

const getLocation = (participant) => participant.location || {};

const serializeParticipant = (entry, viewerId) => {
  const { participant, role } = entry;
  const location = getLocation(participant);
  const isSelf = idsEqual(participant.userId, viewerId);
  const shouldMaskLocation = participant.isGhost === true && !isSelf;
  const lat = shouldMaskLocation ? null : location.lat ?? null;
  const lng = shouldMaskLocation ? null : location.lng ?? null;

  return {
    userId: participant.userId.toString(),
    name: participant.name || "",
    role,
    location: {
      lat,
      lng,
      updatedAt: location.updatedAt || null
    },
    lat,
    lng,
    accuracy: participant.accuracy ?? null,
    battery: participant.battery ?? null,
    isGhost: participant.isGhost === true,
    lastSeen: participant.lastSeen || null,
    joinedAt: participant.joinedAt || null
  };
};

const serializeGroup = (group, viewerId, options = {}) => {
  const plainGroup = typeof group.toObject === "function" ? group.toObject() : group;
  const participants = getParticipants(plainGroup);
  const viewerRole = getParticipantRole(plainGroup, viewerId) || ROLE.MEMBER;
  const isViewerManager = viewerRole === ROLE.OWNER || viewerRole === ROLE.HOST;

  const serialized = {
    id: plainGroup._id.toString(),
    name: plainGroup.name,
    status: plainGroup.status,
    ownerId: plainGroup.owner.userId.toString(),
    hostIds: (plainGroup.hostMembers || []).map((participant) => participant.userId.toString()),
    managerIds: [
      plainGroup.owner.userId.toString(),
      ...(plainGroup.hostMembers || []).map((participant) => participant.userId.toString())
    ],
    viewerRole,
    memberCount: participants.length,
    createdAt: plainGroup.createdAt,
    updatedAt: plainGroup.updatedAt
  };

  if (options.includeInviteCode && isViewerManager) {
    serialized.inviteCode = plainGroup.inviteCode;
    serialized.code = plainGroup.inviteCode;
  }

  if (options.includeMembers) {
    serialized.members = participants.map((participant) => serializeParticipant(participant, viewerId));
  }

  return serialized;
};

const createGroup = async (user, input) => {
  await assertCanCreateGroup(user);

  for (let attempt = 0; attempt < MAX_CODE_GENERATION_ATTEMPTS; attempt++) {
    const inviteCode = generateInviteCode();

    try {
      const group = await Group.create({
        name: input.name,
        inviteCode,
        owner: buildParticipant(user),
        hostMembers: [],
        groupMembers: []
      });

      return serializeGroup(group, user._id, {
        includeInviteCode: true,
        includeMembers: true
      });
    } catch (error) {
      if (error.code !== 11000 || attempt === MAX_CODE_GENERATION_ATTEMPTS - 1) {
        throw error;
      }
    }
  }

  throw createError(500, "Không thể tạo group");
};

const updateGroup = async (groupId, userId, input) => {
  ensureValidObjectId(groupId, "groupId");

  const group = await Group.findOneAndUpdate(
    {
      _id: groupId,
      status: "Live",
      $or: [
        { "owner.userId": userId },
        { "hostMembers.userId": userId }
      ]
    },
    { $set: { name: input.name } },
    { new: true, runValidators: true }
  );

  if (!group) {
    await buildGroupNotFoundOrForbiddenError(groupId, userId, assertManager);
    throw createError(409, "Không thể cập nhật group do xung đột trạng thái");
  }

  return serializeGroup(group, userId, {
    includeInviteCode: true,
    includeMembers: true
  });
};

const joinGroup = async (user, input) => {
  const existingGroup = await Group.findOne({
    inviteCode: input.code,
    status: "Live"
  }).lean();

  if (!existingGroup) {
    throw createError(404, "Invite code không hợp lệ hoặc đã hết hiệu lực");
  }

  if (isParticipant(existingGroup, user._id)) {
    throw createError(409, "Bạn đã tham gia group này");
  }

  await assertCanJoinGroup(user);

  const group = await Group.findOneAndUpdate(
    {
      _id: existingGroup._id,
      status: "Live",
      "owner.userId": { $ne: user._id },
      "hostMembers.userId": { $ne: user._id },
      "groupMembers.userId": { $ne: user._id }
    },
    { $push: { groupMembers: buildParticipant(user) } },
    { new: true, runValidators: true }
  );

  if (group) {
    await createNotificationSafely({
      userId: user._id,
      type: "group",
      title: "Joined group",
      message: `You joined ${existingGroup.name}.`,
      relatedEntityId: existingGroup._id,
      metadata: {
        groupId: existingGroup._id.toString(),
        actorId: user._id.toString(),
        event: "group_join_self"
      }
    });

    await createGroupNotifications(
      existingGroup,
      user._id,
      () => ({
        type: "group",
        title: "New group member",
        message: `${user.name || "A traveler"} joined ${existingGroup.name}.`,
        relatedEntityId: existingGroup._id,
        metadata: {
          groupId: existingGroup._id.toString(),
          actorId: user._id.toString(),
          event: "group_join"
        }
      })
    );

    return serializeGroup(group, user._id, {
      includeInviteCode: true,
      includeMembers: true
    });
  }

  throw createError(409, "Không thể tham gia group do xung đột trạng thái");
};

const listMyGroups = async (userId) => {
  const groups = await Group.find({
    status: "Live",
    $or: [
      { "owner.userId": userId },
      { "hostMembers.userId": userId },
      { "groupMembers.userId": userId }
    ]
  })
    .sort({ updatedAt: -1 })
    .lean();

  return groups.map((group) => serializeGroup(group, userId, {
    includeInviteCode: true,
    includeMembers: false
  }));
};

const getGroupDetails = async (groupId, userId) => {
  const group = await getGroupByIdLean(groupId);
  assertParticipant(group, userId);

  return serializeGroup(group, userId, {
    includeInviteCode: true,
    includeMembers: true
  });
};

const buildLocationSet = (path, input, now) => {
  const $set = {
    [`${path}.location.lat`]: input.lat,
    [`${path}.location.lng`]: input.lng,
    [`${path}.location.updatedAt`]: now,
    [`${path}.lastSeen`]: now
  };

  if (input.accuracy !== undefined) {
    $set[`${path}.accuracy`] = input.accuracy;
  }

  if (input.battery !== undefined) {
    $set[`${path}.battery`] = input.battery;
  }

  if (input.isGhost !== undefined) {
    $set[`${path}.isGhost`] = input.isGhost;
  }

  return $set;
};

const updateLocation = async (groupId, userId, input) => {
  ensureValidObjectId(groupId, "groupId");
  const now = new Date();

  let group = await Group.findOneAndUpdate(
    { _id: groupId, "owner.userId": userId },
    { $set: buildLocationSet("owner", input, now) },
    { new: true, runValidators: true }
  );

  if (!group) {
    group = await Group.findOneAndUpdate(
      { _id: groupId, "hostMembers.userId": userId },
      { $set: buildLocationSet("hostMembers.$", input, now) },
      { new: true, runValidators: true }
    );
  }

  if (!group) {
    group = await Group.findOneAndUpdate(
      { _id: groupId, "groupMembers.userId": userId },
      { $set: buildLocationSet("groupMembers.$", input, now) },
      { new: true, runValidators: true }
    );
  }

  if (!group) {
    const existingGroup = await getGroupByIdLean(groupId);
    assertParticipant(existingGroup, userId);
    throw createError(409, "Không thể cập nhật location do xung đột trạng thái");
  }

  return serializeGroup(group, userId, {
    includeInviteCode: true,
    includeMembers: true
  });
};

const leaveGroup = async (groupId, userId) => {
  ensureValidObjectId(groupId, "groupId");

  const group = await getGroupByIdLean(groupId);
  const participant = findParticipant(group, userId);
  if (!participant) {
    throw createError(403, "Bạn không phải thành viên của nhóm này");
  }

  if (participant.role === ROLE.OWNER) {
    if (getParticipants(group).length > 1) {
      throw createError(409, "Owner phải xóa group hoặc chuyển owner trước khi rời group");
    }

    const result = await Group.deleteOne({
      _id: group._id,
      "owner.userId": userId,
      hostMembers: { $size: 0 },
      groupMembers: { $size: 0 }
    });

    if (result.deletedCount !== 1) {
      throw createError(409, "Không thể rời group do xung đột trạng thái");
    }

    return {
      deleted: true,
      groupId: group._id.toString()
    };
  }

  const pullPath = participant.role === ROLE.HOST ? "hostMembers" : "groupMembers";
  const updatedGroup = await Group.findOneAndUpdate(
    {
      _id: groupId,
      [`${pullPath}.userId`]: userId
    },
    { $pull: { [pullPath]: { userId } } },
    { new: true, runValidators: true }
  );

  if (!updatedGroup) {
    throw createError(409, "Không thể rời group do xung đột trạng thái");
  }

  return serializeGroup(updatedGroup, userId, {
    includeInviteCode: false,
    includeMembers: false
  });
};

const removeMember = async (groupId, actorId, targetUserId) => {
  ensureValidObjectId(targetUserId, "userId");
  ensureValidObjectId(groupId, "groupId");

  if (idsEqual(actorId, targetUserId)) {
    throw createError(409, "Không thể tự xóa chính mình khỏi group bằng endpoint kick");
  }

  const existingGroup = await getGroupByIdLean(groupId);
  const actorRole = getParticipantRole(existingGroup, actorId);
  const targetRole = getParticipantRole(existingGroup, targetUserId);

  if (!actorRole) {
    throw createError(403, "Bạn không phải thành viên của nhóm này");
  }

  if (!targetRole) {
    if (actorRole === ROLE.OWNER || actorRole === ROLE.HOST) {
      throw createError(404, "Thành viên không tồn tại trong group");
    }
    throw createError(403, "Chỉ Owner hoặc Host của nhóm mới được thực hiện thao tác này");
  }

  let pullPath;
  if (actorRole === ROLE.OWNER) {
    if (targetRole === ROLE.OWNER) {
      throw createError(409, "Owner không thể tự kick chính mình");
    }
    pullPath = targetRole === ROLE.HOST ? "hostMembers" : "groupMembers";
  } else if (actorRole === ROLE.HOST) {
    if (targetRole !== ROLE.MEMBER) {
      throw createError(403, "Host chỉ có thể xóa thành viên thường");
    }
    pullPath = "groupMembers";
  } else {
    throw createError(403, "Chỉ Owner hoặc Host của nhóm mới được thực hiện thao tác này");
  }

  const group = await Group.findOneAndUpdate(
    {
      _id: groupId,
      $or: [
        { "owner.userId": actorId },
        { "hostMembers.userId": actorId }
      ],
      [`${pullPath}.userId`]: targetUserId
    },
    { $pull: { [pullPath]: { userId: targetUserId } } },
    { new: true, runValidators: true }
  );

  if (!group) {
    throw createError(409, "Không thể xóa thành viên do xung đột trạng thái");
  }

  return serializeGroup(group, actorId, {
    includeInviteCode: true,
    includeMembers: true
  });
};

const promoteHost = async (groupId, actorId, newHostId) => {
  ensureValidObjectId(newHostId, "newHostId");
  ensureValidObjectId(groupId, "groupId");

  if (idsEqual(actorId, newHostId)) {
    throw createError(409, "Owner đã là quyền cao nhất của group");
  }

  const targetObjectId = new mongoose.Types.ObjectId(newHostId);
  const now = new Date();
  const group = await Group.findOneAndUpdate(
    {
      _id: new mongoose.Types.ObjectId(groupId),
      $and: [
        { "owner.userId": actorId },
        { "owner.userId": { $ne: targetObjectId } },
        { "hostMembers.userId": { $ne: targetObjectId } },
        { "groupMembers.userId": targetObjectId }
      ]
    },
    [
      {
        $set: {
          hostMembers: {
            $concatArrays: [
              "$hostMembers",
              {
                $filter: {
                  input: "$groupMembers",
                  as: "member",
                  cond: { $eq: ["$$member.userId", targetObjectId] }
                }
              }
            ]
          },
        groupMembers: {
          $filter: {
            input: "$groupMembers",
            as: "member",
            cond: { $ne: ["$$member.userId", targetObjectId] }
          }
        },
        updatedAt: now
      }
    }
  ],
    { new: true }
  );

  if (!group) {
    const existingGroup = await buildGroupNotFoundOrForbiddenError(groupId, actorId, assertOwner);
    const targetRole = getParticipantRole(existingGroup, newHostId);

    if (!targetRole) {
      throw createError(400, "newHostId phải là thành viên của group");
    }

    if (targetRole === ROLE.OWNER || targetRole === ROLE.HOST) {
      throw createError(409, "User này đã có quyền quản trị group");
    }

    throw createError(409, "Không thể promote Host do xung đột trạng thái");
  }

  return serializeGroup(group, actorId, {
    includeInviteCode: true,
    includeMembers: true
  });
};

const resetInviteCode = async (groupId, actorId) => {
  ensureValidObjectId(groupId, "groupId");

  for (let attempt = 0; attempt < MAX_CODE_GENERATION_ATTEMPTS; attempt++) {
    const inviteCode = generateInviteCode();

    try {
      const group = await Group.findOneAndUpdate(
        {
          _id: groupId,
          $or: [
            { "owner.userId": actorId },
            { "hostMembers.userId": actorId }
          ]
        },
        { $set: { inviteCode } },
        { new: true, runValidators: true }
      );

      if (!group) {
        await buildGroupNotFoundOrForbiddenError(groupId, actorId, assertManager);
        throw createError(409, "Không thể reset invite code do xung đột trạng thái");
      }

      return serializeGroup(group, actorId, {
        includeInviteCode: true,
        includeMembers: true
      });
    } catch (error) {
      if (error.code !== 11000 || attempt === MAX_CODE_GENERATION_ATTEMPTS - 1) {
        throw error;
      }
    }
  }

  throw createError(500, "Không thể reset invite code");
};

const sharePlaceToGroup = async (groupId, user, input = {}) => {
  ensureValidObjectId(groupId, "groupId");
  ensureValidObjectId(input.placeId, "placeId");

  const [group, place] = await Promise.all([
    getGroupByIdLean(groupId),
    Place.findById(input.placeId).select("name address").lean()
  ]);

  if (!place) {
    throw createError(404, "Place not found");
  }

  assertParticipant(group, user._id);

  const placeUrl = normalizeShareUrl(input.placeUrl, place._id.toString());
  const placeName = place.name || input.placeName || "this place";
  const content = `${user.name || "A traveler"} shared ${placeName}: ${placeUrl}`;

  const message = await Message.create({
    groupId: group._id,
    sender: user._id,
    senderName: user.name || "Traveler",
    senderAvatar: user.avatarUrl || "",
    content
  });

  await createNotificationSafely({
    userId: user._id,
    type: "group",
    title: "Place shared",
    message: `You shared ${placeName} in ${group.name}.`,
    relatedEntityId: place._id,
    metadata: {
      groupId: group._id.toString(),
      placeId: place._id.toString(),
      placeUrl,
      actorId: user._id.toString(),
      event: "place_share_self"
    }
  });

  const notifiedCount = await createGroupNotifications(
    group,
    user._id,
    () => ({
      type: "group",
      title: "Place shared in group",
      message: `${user.name || "A traveler"} shared ${placeName} in ${group.name}.`,
      relatedEntityId: place._id,
      metadata: {
        groupId: group._id.toString(),
        placeId: place._id.toString(),
        placeUrl,
        actorId: user._id.toString(),
        event: "place_share"
      }
    })
  );

  return {
    message,
    notifiedCount,
    place: {
      id: place._id.toString(),
      name: placeName,
      address: place.address || ""
    }
  };
};

const deleteGroup = async (groupId, actorId) => {
  ensureValidObjectId(groupId, "groupId");

  const group = await Group.findOneAndDelete({
    _id: groupId,
    "owner.userId": actorId
  });

  if (!group) {
    await buildGroupNotFoundOrForbiddenError(groupId, actorId, assertOwner);
    throw createError(409, "Không thể xóa group do xung đột trạng thái");
  }

  return {
    deleted: true,
    groupId: group._id.toString()
  };
};

module.exports = {
  ROLE_GROUP_LIMITS,
  createGroup,
  updateGroup,
  joinGroup,
  listMyGroups,
  getGroupDetails,
  updateLocation,
  leaveGroup,
  removeMember,
  transferHost: promoteHost,
  resetInviteCode,
  sharePlaceToGroup,
  deleteGroup,
  serializeGroup
};
