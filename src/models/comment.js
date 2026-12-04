const mongoose = require("mongoose");

const commentSchema = new mongoose.Schema(
  {
    itemType: {
      type: String,
      enum: ["Item", "Service", "Request"],
      required: true,
    },

    itemId: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },

    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    content: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 1000,
    },

    parentComment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Comment",
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Disable casting for queries
commentSchema.set("castForQuery", false);

const Comment = mongoose.model("Comment", commentSchema);

module.exports = Comment;
