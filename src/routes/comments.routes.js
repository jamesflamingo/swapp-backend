const express = require("express");
const mongoose = require("mongoose");
const authMiddleware = require("../middleware/auth.middleware");

const router = express.Router({ mergeParams: true });

// Raw MongoDB collection access
function getCommentsCol() {
  return mongoose.connection.db.collection('comments');
}

function getUsersCol() {
  return mongoose.connection.db.collection('users');
}

// GET ALL COMMENTS
router.get("/", async (req, res, next) => {
  try {
    const { itemId } = req.params;
    const itemType = req.itemType;

    const isValidId = mongoose.Types.ObjectId.isValid(itemId) || 
                      itemId === "services-page" || itemId === "requests-page" || itemId === "items-page";

    if (!isValidId) return res.status(400).json({ message: "Invalid ID" });
    if (!itemType || !["Item", "Service", "Request"].includes(itemType)) return res.status(400).json({ message: "Invalid item type" });

    const queryItemId = mongoose.Types.ObjectId.isValid(itemId) ? new mongoose.Types.ObjectId(itemId) : itemId;

    const comments = await getCommentsCol().find({ itemId: queryItemId, itemType, parentComment: null }).toArray();
    
    // Populate authors
    if (comments.length > 0) {
      const authorIds = comments.map(c => c.author);
      const authors = await getUsersCol().find({ _id: { $in: authorIds } }).toArray();
      const authorsMap = new Map(authors.map(a => [a._id.toString(), a]));
      comments.forEach(c => {
        const author = authorsMap.get(c.author.toString());
        c.author = { _id: c.author, name: author?.name || "Unknown" };
      });
    }

    const commentIds = comments.map(c => c._id);
    let replies = [];
    
    if (commentIds.length > 0) {
      replies = await getCommentsCol().find({ itemId: queryItemId, itemType, parentComment: { $in: commentIds } }).toArray();
      
      if (replies.length > 0) {
        const authorIds = replies.map(r => r.author);
        const authors = await getUsersCol().find({ _id: { $in: authorIds } }).toArray();
        const authorsMap = new Map(authors.map(a => [a._id.toString(), a]));
        replies.forEach(r => {
          const author = authorsMap.get(r.author.toString());
          r.author = { _id: r.author, name: author?.name || "Unknown" };
        });
      }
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
      
      const parent = await getCommentsCol().findOne({
        _id: new mongoose.Types.ObjectId(parentComment),
        itemId: queryItemId,
        itemType,
        parentComment: null,
      });

      if (!parent) return res.status(404).json({ message: "Parent comment not found" });
    }

    const result = await getCommentsCol().insertOne({
      itemId: queryItemId,
      itemType,
      author: new mongoose.Types.ObjectId(req.user.id),
      content: content.trim(),
      parentComment: parentComment ? new mongoose.Types.ObjectId(parentComment) : null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const newComment = await getCommentsCol().findOne({ _id: result.insertedId });
    const author = await getUsersCol().findOne({ _id: newComment.author });
    newComment.author = { _id: newComment.author, name: author?.name || "Unknown" };
    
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

    const comment = await getCommentsCol().findOne({
      _id: new mongoose.Types.ObjectId(commentId),
      itemId: queryItemId,
      itemType,
    });

    if (!comment) return res.status(404).json({ message: "Comment not found" });
    if (comment.author.toString() !== req.user.id) return res.status(403).json({ message: "Not allowed" });

    if (!comment.parentComment) {
      await getCommentsCol().deleteMany({ parentComment: comment._id });
    }

    await getCommentsCol().deleteOne({ _id: comment._id });
    return res.status(200).json({ message: "Deleted" });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
