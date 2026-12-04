
const express = require("express");
const mongoose = require("mongoose");
const authMiddleware = require("../middleware/auth.middleware");

const router = express.Router({ mergeParams: true });

// Get database connection directly without Mongoose schema casting
function getDB() {
  return mongoose.connection.db;
}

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

    const db = getDB();
    const commentsCollection = db.collection('comments');

    // For non-string IDs, convert to ObjectId
    let queryItemId = itemId;
    if (mongoose.Types.ObjectId.isValid(itemId)) {
      queryItemId = new mongoose.Types.ObjectId(itemId);
    }

    const comments = await commentsCollection.find({
      itemId: queryItemId,
      itemType,
      parentComment: null,
    }).toArray();

    // Populate authors
    if (comments.length > 0) {
      const authorIds = comments.map(c => c.author);
      const usersCollection = db.collection("users");
      const authors = await usersCollection.find({ _id: { $in: authorIds } }).toArray();
      const authorsMap = new Map(authors.map(a => [a._id.toString(), { name: a.name }]));

      comments.forEach(c => {
        c.author = authorsMap.get(c.author.toString()) || { name: "Unknown" };
      });
    }

    comments.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

    // Get replies
    const commentIds = comments.map((comment) => comment._id);
    let replies = [];
    
    if (commentIds.length > 0) {
      replies = await commentsCollection.find({
        itemId: queryItemId,
        itemType,
        parentComment: { $in: commentIds },
      }).toArray();

      // Populate authors for replies
      if (replies.length > 0) {
        const replyAuthorIds = replies.map(r => r.author);
        const usersCollection = db.collection("users");
        const replyAuthors = await usersCollection.find({ _id: { $in: replyAuthorIds } }).toArray();
        const replyAuthorsMap = new Map(replyAuthors.map(a => [a._id.toString(), { name: a.name }]));

        replies.forEach(r => {
          r.author = replyAuthorsMap.get(r.author.toString()) || { name: "Unknown" };
        });
      }

      replies.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    }

    // Build result with replies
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

    const db = getDB();
    const commentsCollection = db.collection('comments');

    // For non-string IDs, convert to ObjectId
    let queryItemId = itemId;
    if (mongoose.Types.ObjectId.isValid(itemId)) {
      queryItemId = new mongoose.Types.ObjectId(itemId);
    }

    // Validate parent comment if provided
    if (parentComment) {
      if (!mongoose.Types.ObjectId.isValid(parentComment)) {
        return res.status(400).json({
          message: "Invalid parent comment ID",
        });
      }

      const parent = await commentsCollection.findOne({
        _id: new mongoose.Types.ObjectId(parentComment),
        itemId: queryItemId,
        itemType,
        parentComment: null,
      });

      if (!parent) {
        return res.status(404).json({
          message: "Parent comment not found",
        });
      }
    }

    // Create new comment
    const result = await commentsCollection.insertOne({
      itemId: queryItemId,
      itemType,
      author: new mongoose.Types.ObjectId(req.user.id),
      content: content.trim(),
      parentComment: parentComment ? new mongoose.Types.ObjectId(parentComment) : null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Get the created comment with populated author
    const newComment = await commentsCollection.findOne({ _id: result.insertedId });
    
    // Populate author
    if (newComment) {
      const usersCollection = db.collection("users");
      const author = await usersCollection.findOne({ _id: newComment.author });
      newComment.author = { name: author?.name || "Unknown" };
    }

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

    const db = getDB();
    const commentsCollection = db.collection('comments');

    // For non-string IDs, convert to ObjectId
    let queryItemId = itemId;
    if (mongoose.Types.ObjectId.isValid(itemId)) {
      queryItemId = new mongoose.Types.ObjectId(itemId);
    }

    const comment = await commentsCollection.findOne({
      _id: new mongoose.Types.ObjectId(commentId),
      itemId: queryItemId,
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

    // Delete replies when their parent comment is deleted
    if (!comment.parentComment) {
      await commentsCollection.deleteMany({
        parentComment: comment._id,
      });
    }

    await commentsCollection.deleteOne({ _id: comment._id });

    return res.status(200).json({
      message: "Comment deleted successfully",
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
