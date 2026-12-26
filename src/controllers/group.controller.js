const groupService = require("../services/group/group.service");
const responseHelper = require("../helpers/response.helper");
const validationHelper = require("../helpers/validation.helper");

const createGroup = async (req, res, next) => {
  try {
    const validation = validationHelper.validateGroupNameInput(req.body);
    if (!validation.isValid) {
      return res.status(400).json(responseHelper.error(validation.errors.join("; ")));
    }

    const group = await groupService.createGroup(req.user, validation.validated);

    return res.status(201).json(
      responseHelper.success("Group đã được tạo", group)
    );
  } catch (error) {
    next(error);
  }
};

const updateGroup = async (req, res, next) => {
  try {
    const validation = validationHelper.validateGroupNameInput(req.body);
    if (!validation.isValid) {
      return res.status(400).json(responseHelper.error(validation.errors.join("; ")));
    }

    const group = await groupService.updateGroup(
      req.params.groupId,
      req.user._id,
      validation.validated
    );

    return res.status(200).json(
      responseHelper.success("Group đã được cập nhật", group)
    );
  } catch (error) {
    next(error);
  }
};

const joinGroup = async (req, res, next) => {
  try {
    const validation = validationHelper.validateJoinGroupInput(req.body);
    if (!validation.isValid) {
      return res.status(400).json(responseHelper.error(validation.errors.join("; ")));
    }

    const group = await groupService.joinGroup(req.user, validation.validated);

    return res.status(200).json(
      responseHelper.success("Tham gia group thành công", group)
    );
  } catch (error) {
    next(error);
  }
};

const listMyGroups = async (req, res, next) => {
  try {
    const groups = await groupService.listMyGroups(req.user._id);

    return res.status(200).json(
      responseHelper.success("Danh sách group của tôi", groups, {
        total: groups.length
      })
    );
  } catch (error) {
    next(error);
  }
};

const getGroupDetails = async (req, res, next) => {
  try {
    const group = await groupService.getGroupDetails(req.params.groupId, req.user._id);

    return res.status(200).json(
      responseHelper.success("Chi tiết group", group)
    );
  } catch (error) {
    next(error);
  }
};

const updateLocation = async (req, res, next) => {
  try {
    const validation = validationHelper.validateGroupLocationInput(req.body);
    if (!validation.isValid) {
      return res.status(400).json(responseHelper.error(validation.errors.join("; ")));
    }

    const group = await groupService.updateLocation(
      req.params.groupId,
      req.user._id,
      validation.validated
    );

    return res.status(200).json(
      responseHelper.success("Location đã được cập nhật", group)
    );
  } catch (error) {
    next(error);
  }
};

const leaveGroup = async (req, res, next) => {
  try {
    const result = await groupService.leaveGroup(req.params.groupId, req.user._id);

    return res.status(200).json(
      responseHelper.success("Đã rời group", result)
    );
  } catch (error) {
    next(error);
  }
};

const removeMember = async (req, res, next) => {
  try {
    const group = await groupService.removeMember(
      req.params.groupId,
      req.user._id,
      req.params.userId
    );

    return res.status(200).json(
      responseHelper.success("Đã xóa thành viên khỏi group", group)
    );
  } catch (error) {
    next(error);
  }
};

const transferHost = async (req, res, next) => {
  try {
    const validation = validationHelper.validateTransferHostInput(req.body);
    if (!validation.isValid) {
      return res.status(400).json(responseHelper.error(validation.errors.join("; ")));
    }

    const group = await groupService.transferHost(
      req.params.groupId,
      req.user._id,
      validation.validated.newHostId
    );

    return res.status(200).json(
      responseHelper.success("Đã promote Host", group)
    );
  } catch (error) {
    next(error);
  }
};

const resetInviteCode = async (req, res, next) => {
  try {
    const group = await groupService.resetInviteCode(req.params.groupId, req.user._id);

    return res.status(200).json(
      responseHelper.success("Invite code đã được reset", group)
    );
  } catch (error) {
    next(error);
  }
};

const sharePlace = async (req, res, next) => {
  try {
    const result = await groupService.sharePlaceToGroup(req.params.groupId, req.user, req.body);

    return res.status(201).json(
      responseHelper.success("Place shared to group", result)
    );
  } catch (error) {
    next(error);
  }
};

const deleteGroup = async (req, res, next) => {
  try {
    const result = await groupService.deleteGroup(req.params.groupId, req.user._id);

    return res.status(200).json(
      responseHelper.success("Group đã được xóa", result)
    );
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createGroup,
  updateGroup,
  joinGroup,
  listMyGroups,
  getGroupDetails,
  updateLocation,
  leaveGroup,
  removeMember,
  transferHost,
  resetInviteCode,
  sharePlace,
  deleteGroup
};
