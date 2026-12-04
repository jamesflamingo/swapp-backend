
const express = require("express");
const mongoose = require("mongoose");
const Comment = require("../models/comment");
const authMiddleware = require("../middleware/auth.middleware");

const router = express.Router({ mergeParams: true });

// GET ALL COMMENTS FOR AN ITEM/SERVICE/REQUEST, INCLUDING REPLIES
router.get("/", async (req, res, next) => {
  try {
    const { itemId } = req.params;
    const itemType = req.itemType;

    // Allow special global page IDs or valid ObjectIds
    const isValidId = mongoose.Types.ObjectId.isValid(itemId) || 
                      itemId === "services-page" || 
                      itemId === "requests-page" || 
                      itemId === "items-page";

    if (!isValidId) {
      return res.status(400).json({
        message: "Invalid ID",
      });
    }

    if (!itemType || !["Item", "Service", "Request"].includes(itemType)) {
      return res.status(400).json({
        message: "Invalid item type",
      });
    }

    const comments = await Comment.find({
      itemId,
      itemType,
      parentComment: null,
    })
      .populate("author", "name")
      .sort({ createdAt: 1 })
      .lean();

    const commentIds = comments.map((comment) => comment._id);

    const replies = commentIds.length
      ? await Comment.find({
          itemId,
          itemType,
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
    const itemType = req.itemType;
    const { content, parentComment } = req.body || {};

    // Allow special global page IDs or valid ObjectIds
    const isValidId = mongoose.Types.ObjectId.isValid(itemId) || 
                      itemId === "services-page" || 
                      itemId === "requests-page" || 
                      itemId === "items-page";

    if (!isValidId) {
      return res.status(400).json({
        message: "Invalid ID",
      });
    }

    if (!itemType || !["Item", "Service", "Request"].includes(itemType)) {
      return res.status(400).json({
        message: "Invalid item type",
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
        itemId,
        itemType,
        parentComment: null,
      });

      if (!parent) {
        return res.status(404).json({
          message: "Parent comment not found",
        });
      }
    }

    const newComment = await Comment.create({
      itemId,
      itemType,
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
    const itemType = req.itemType;

    // Allow special global page IDs or valid ObjectIds for itemId
    // But commentId must always be a valid ObjectId
    const isValidItemId = mongoose.Types.ObjectId.isValid(itemId) || 
                          itemId === "services-page" || 
                          itemId === "requests-page" || 
                          itemId === "items-page";

    if (!isValidItemId || !mongoose.Types.ObjectId.isValid(commentId)) {
      return res.status(400).json({
        message: "Invalid ID",
      });
    }

    if (!itemType || !["Item", "Service", "Request"].includes(itemType)) {
      return res.status(400).json({
        message: "Invalid item type",
      });
    }

    const comment = await Comment.findOne({
      _id: commentId,
      itemId,
      itemType,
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
