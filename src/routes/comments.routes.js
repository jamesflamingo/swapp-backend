
const express = require("express");
const mongoose = require("mongoose");
const Comment = require("../models/comment");
const Item = require("../models/item");
const authMiddleware = require("../middleware/auth.middleware");

const router = express.Router({ mergeParams: true });

// GET ALL COMMENTS FOR AN ITEM, INCLUDING REPLIES
router.get("/", async (req, res, next) => {
  try {
    const { itemId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(itemId)) {
      return res.status(400).json({
        message: "Invalid Item ID",
      });
    }

    const item = await Item.findById(itemId);

    if (!item) {
      return res.status(404).json({
        message: "Item not found",
      });
    }

    const comments = await Comment.find({
      item: itemId,
      parentComment: null,
    })
      .populate("author", "name")
      .sort({ createdAt: 1 })
      .lean();

    const commentIds = comments.map((comment) => comment._id);

    const replies = commentIds.length
      ? await Comment.find({
          item: itemId,
          parentComment: { $in: commentIds },
        })
          .populate("author", "name")
          .sort({ createdAt: 1 })
          .lean()
      : [];

    const repliesByParent = new Map();

    replies.forEach((reply) => {
      const parentId = reply.parentComment.toString();

      if (!repliesByParent.has(parentId)) {
        repliesByParent.set(parentId, []);
      }

      repliesByParent.get(parentId).push(reply);
    });

    const result = comments.map((comment) => ({
      ...comment,
      replies: repliesByParent.get(comment._id.toString()) || [],
    }));

    return res.status(200).json(result);
  } catch (error) {
    return next(error);
  }
});

// CREATE COMMENT OR REPLY
router.post("/", authMiddleware, async (req, res, next) => {
  try {
    const { itemId } = req.params;
    const { content, parentComment } = req.body || {};

    if (!mongoose.Types.ObjectId.isValid(itemId)) {
      return res.status(400).json({
        message: "Invalid Item ID",
      });
    }

    const item = await Item.findById(itemId);

    if (!item) {
      return res.status(404).json({
        message: "Item not found",
      });
    }

    if (
      typeof content !== "string" ||
      content.trim().length === 0 ||
      content.trim().length > 1000
    ) {
      return res.status(400).json({
        message: "Comment must contain between 1 and 1000 characters.",
      });
    }

    if (parentComment) {
      if (!mongoose.Types.ObjectId.isValid(parentComment)) {
        return res.status(400).json({
          message: "Invalid parent comment ID",
        });
      }

      const parent = await Comment.findOne({
        _id: parentComment,
        item: itemId,
        parentComment: null,
      });

      if (!parent) {
        return res.status(404).json({
          message: "Parent comment not found",
        });
      }
    }

    const newComment = await Comment.create({
      item: itemId,
      author: req.user.id,
      content: content.trim(),
      parentComment: parentComment || null,
    });

    await newComment.populate("author", "name");

    return res.status(201).json(newComment);
  } catch (error) {
    return next(error);
  }
});

// DELETE OWN COMMENT OR REPLY
router.delete("/:commentId", authMiddleware, async (req, res, next) => {
  try {
    const { itemId, commentId } = req.params;

    if (
      !mongoose.Types.ObjectId.isValid(itemId) ||
      !mongoose.Types.ObjectId.isValid(commentId)
    ) {
      return res.status(400).json({
        message: "Invalid ID",
      });
    }

    const comment = await Comment.findOne({
      _id: commentId,
      item: itemId,
    });

    if (!comment) {
      return res.status(404).json({
        message: "Comment not found",
      });
    }

    if (comment.author.toString() !== req.user.id) {
      return res.status(403).json({
        message: "You are not allowed to delete this comment",
      });
    }

    // Delete replies when their parent comment is deleted.
    if (!comment.parentComment) {
      await Comment.deleteMany({
        parentComment: comment._id,
      });
    }

    await comment.deleteOne();

    return res.status(200).json({
      message: "Comment deleted successfully",
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
