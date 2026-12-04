const express = require("express");
const mongoose = require("mongoose");
const Comment = require("../models/comment");
const authMiddleware = require("../middleware/auth.middleware");

const router = express.Router({ mergeParams: true });

// GET ALL COMMENTS
router.get("/", async (req, res, next) => {
  try {
    const { itemId } = req.params;
    const itemType = req.itemType;

    const isValidId = mongoose.Types.ObjectId.isValid(itemId) || 
                      itemId === "services-page" || itemId === "requests-page" || itemId === "items-page";

    if (!isValidId) return res.status(400).json({ message: "Invalid ID" });
    if (!itemType || !["Item", "Service", "Request"].includes(itemType)) return res.status(400).json({ message: "Invalid item type" });

    const queryFilter = {
      itemId: mongoose.Types.ObjectId.isValid(itemId) ? new mongoose.Types.ObjectId(itemId) : itemId,
      itemType,
      parentComment: null,
    };

    const comments = await Comment.find(queryFilter).populate("author", "name").sort({ createdAt: 1 }).lean();
    const commentIds = comments.map(c => c._id);
    
    let replies = [];
    if (commentIds.length > 0) {
      replies = await Comment.find({
        itemId: queryFilter.itemId,
        itemType,
        parentComment: { $in: commentIds },
      }).populate("author", "name").sort({ createdAt: 1 }).lean();
    }

    const repliesByParent = new Map();
    replies.forEach(reply => {
      const parentId = reply.parentComment.toString();
      if (!repliesByParent.has(parentId)) repliesByParent.set(parentId, []);
      repliesByParent.get(parentId).push(reply);
    });

    const result = comments.map(comment => ({
      ...comment,
      replies: repliesByParent.get(comment._id.toString()) || [],
    }));

    return res.status(200).json(result);
  } catch (error) {
    return next(error);
  }
});

// CREATE COMMENT
router.post("/", authMiddleware, async (req, res, next) => {
  try {
    const { itemId } = req.params;
    const itemType = req.itemType;
    const { content, parentComment } = req.body || {};

    const isValidId = mongoose.Types.ObjectId.isValid(itemId) || 
                      itemId === "services-page" || itemId === "requests-page" || itemId === "items-page";

    if (!isValidId) return res.status(400).json({ message: "Invalid ID" });
    if (!itemType || !["Item", "Service", "Request"].includes(itemType)) return res.status(400).json({ message: "Invalid item type" });
    if (!content || content.trim().length === 0 || content.trim().length > 1000) {
      return res.status(400).json({ message: "Comment must contain between 1 and 1000 characters." });
    }

    const queryItemId = mongoose.Types.ObjectId.isValid(itemId) ? new mongoose.Types.ObjectId(itemId) : itemId;

    if (parentComment) {
      if (!mongoose.Types.ObjectId.isValid(parentComment)) return res.status(400).json({ message: "Invalid parent comment ID" });
      
      const parent = await Comment.findOne({
        _id: parentComment,
        itemId: queryItemId,
        itemType,
        parentComment: null,
      });

      if (!parent) return res.status(404).json({ message: "Parent comment not found" });
    }

    const newComment = await Comment.create({
      itemId: queryItemId,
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

// DELETE COMMENT
router.delete("/:commentId", authMiddleware, async (req, res, next) => {
  try {
    const { itemId, commentId } = req.params;
    const itemType = req.itemType;

    const isValidItemId = mongoose.Types.ObjectId.isValid(itemId) || 
                          itemId === "services-page" || itemId === "requests-page" || itemId === "items-page";

    if (!isValidItemId || !mongoose.Types.ObjectId.isValid(commentId)) return res.status(400).json({ message: "Invalid ID" });
    if (!itemType || !["Item", "Service", "Request"].includes(itemType)) return res.status(400).json({ message: "Invalid item type" });

    const queryItemId = mongoose.Types.ObjectId.isValid(itemId) ? new mongoose.Types.ObjectId(itemId) : itemId;

    const comment = await Comment.findOne({
      _id: commentId,
      itemId: queryItemId,
      itemType,
    });

    if (!comment) return res.status(404).json({ message: "Comment not found" });
    if (comment.author.toString() !== req.user.id) return res.status(403).json({ message: "Not allowed to delete" });

    if (!comment.parentComment) {
      await Comment.deleteMany({ parentComment: comment._id });
    }

    await comment.deleteOne();
    return res.status(200).json({ message: "Comment deleted" });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
