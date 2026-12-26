const { Server } = require("socket.io");
const tokenHelper = require("./helpers/token.helper");
const User = require("./models/user.model");
const Message = require("./models/message.model");
const Group = require("./models/group.model");

const initSocket = (httpServer) => {
  const io = new Server(httpServer, {
    cors: {
      origin: "*", // allow all origins (we can restrict this if needed)
      methods: ["GET", "POST"]
    }
  });

  // Authentication middleware
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token || socket.handshake.headers?.authorization?.split(" ")[1];
      if (!token) {
        return next(new Error("Authentication error: Token missing"));
      }

      const decoded = tokenHelper.validateToken(token);
      if (!decoded || !decoded.isValid) {
        return next(new Error("Authentication error: Invalid or expired token"));
      }

      const user = await User.findById(decoded.sub).lean();
      if (!user || user.isActive === false) {
        return next(new Error("Authentication error: User inactive or not found"));
      }

      if (user.passwordChangedAt && decoded.iat && user.passwordChangedAt.getTime() > decoded.iat * 1000) {
        return next(new Error("Authentication error: Invalid or expired token"));
      }

      // Attach user info to socket
      socket.user = {
        _id: user._id.toString(),
        name: user.name,
        avatarUrl: user.avatarUrl || ""
      };

      next();
    } catch (error) {
      next(new Error("Authentication error: Internal error"));
    }
  });

  io.on("connection", (socket) => {
    // Event: join group room
    socket.on("join_group", async ({ groupId }) => {
      try {
        if (!groupId) return;
        
        // Verify if user is part of group
        const group = await Group.findById(groupId).lean();
        if (!group) {
          socket.emit("error", { message: "Nhóm không tồn tại" });
          return;
        }

        // Check membership
        const isMember = 
          group.owner?.userId?.toString() === socket.user._id ||
          group.hostMembers?.some(m => m.userId?.toString() === socket.user._id) ||
          group.groupMembers?.some(m => m.userId?.toString() === socket.user._id);

        if (!isMember) {
          socket.emit("error", { message: "Bạn không phải thành viên của nhóm này" });
          return;
        }

        // Leave previous group rooms
        const rooms = Array.from(socket.rooms);
        rooms.forEach(room => {
          if (room !== socket.id) {
            socket.leave(room);
          }
        });

        socket.join(groupId);
        socket.emit("joined_group", { groupId });
      } catch (err) {
        console.error("Error joining group socket room:", err);
        socket.emit("error", { message: "Không thể tham gia phòng chat" });
      }
    });

    // Event: send message
    socket.on("send_message", async ({ groupId, content }) => {
      try {
        if (!groupId || !content || !content.trim()) return;

        // Double check membership
        const group = await Group.findById(groupId).lean();
        if (!group) return;

        const isMember = 
          group.owner?.userId?.toString() === socket.user._id ||
          group.hostMembers?.some(m => m.userId?.toString() === socket.user._id) ||
          group.groupMembers?.some(m => m.userId?.toString() === socket.user._id);

        if (!isMember) return;

        // Save to database
        const message = await Message.create({
          groupId,
          sender: socket.user._id,
          senderName: socket.user.name,
          senderAvatar: socket.user.avatarUrl,
          content: content.trim()
        });

        // Broadcast to all sockets in the group room (including sender)
        io.to(groupId).emit("new_message", message);
      } catch (err) {
        console.error("Error sending message via socket:", err);
        socket.emit("error", { message: "Không thể gửi tin nhắn" });
      }
    });

    // Event: typing status
    socket.on("typing", ({ groupId, isTyping }) => {
      if (!groupId) return;
      socket.to(groupId).emit("user_typing", {
        groupId,
        userId: socket.user._id,
        userName: socket.user.name,
        isTyping
      });
    });

    socket.on("disconnect", () => {
      // Clean up if needed
    });
  });

  return io;
};

module.exports = { initSocket };
