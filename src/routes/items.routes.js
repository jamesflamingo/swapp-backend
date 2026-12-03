
const express = require("express");
const mongoose = require("mongoose");
const Item = require("../models/item");
const authMiddleware = require("../middleware/auth.middleware");
const { upload } = require("../middleware/upload.middleware");
const cloudinary = require("../config/cloudinary.config");

const router = express.Router();

// Upload image to Cloudinary
const uploadToCloudinary = (fileBuffer) => {
  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: "swapp/items",
        resource_type: "image",
      },
      (error, result) => {
        if (error) {
          return reject(error);
        }

        resolve(result);
      }
    );

    uploadStream.end(fileBuffer);
  });
};

// Delete image from Cloudinary
const deleteCloudinaryImage = async (publicId) => {
  if (!publicId) return;

  try {
    await cloudinary.uploader.destroy(publicId);
  } catch (error) {
    console.error("Cloudinary deletion error:", error.message);
  }
};

// CREATE ITEM
router.post(
  "/",
  authMiddleware,
  upload.single("image"),
  async (req, res, next) => {
    let uploadedImage = null;

    try {
      const {
        title,
        description,
        category,
        type,
        condition,
      } = req.body || {};

      if (req.file) {
        uploadedImage = await uploadToCloudinary(req.file.buffer);
      }

      const newItem = await Item.create({
        title,
        description,
        category,
        type,
        condition,
        imageUrl: uploadedImage?.secure_url || "",
        imagePublicId: uploadedImage?.public_id || "",
        owner: req.user.id,
      });

      return res.status(201).json(newItem);
    } catch (error) {
      if (uploadedImage?.public_id) {
        await deleteCloudinaryImage(uploadedImage.public_id);
      }

      return next(error);
    }
  }
);

// GET ALL ITEMS
router.get("/", async (req, res, next) => {
  try {
    const items = await Item.find().populate("owner", "name");

    return res.status(200).json(items);
  } catch (error) {
    return next(error);
  }
});

// GET ITEM BY ID
router.get("/:id", async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid Item ID",
      });
    }

    const item = await Item.findById(id).populate("owner", "name");

    if (!item) {
      return res.status(404).json({
        message: "Item not found",
      });
    }

    return res.status(200).json(item);
  } catch (error) {
    return next(error);
  }
});

// UPDATE ITEM
router.put(
  "/:id",
  authMiddleware,
  upload.single("image"),
  async (req, res, next) => {
    let uploadedImage = null;

    try {
      const { id } = req.params;

      if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(400).json({
          message: "Invalid Item ID",
        });
      }

      const item = await Item.findById(id);

      if (!item) {
        return res.status(404).json({
          message: "Item not found",
        });
      }

      if (item.owner.toString() !== req.user.id) {
        return res.status(403).json({
          message: "You are not allowed to edit this Item",
        });
      }

      const {
        title,
        description,
        category,
        type,
        condition,
      } = req.body || {};

      if (title !== undefined) item.title = title;
      if (description !== undefined) item.description = description;
      if (category !== undefined) item.category = category;
      if (type !== undefined) item.type = type;
      if (condition !== undefined) item.condition = condition;

      const previousImagePublicId = item.imagePublicId;

      if (req.file) {
        uploadedImage = await uploadToCloudinary(req.file.buffer);

        item.imageUrl = uploadedImage.secure_url;
        item.imagePublicId = uploadedImage.public_id;
      }

      await item.save();

      if (uploadedImage && previousImagePublicId) {
        await deleteCloudinaryImage(previousImagePublicId);
      }

      return res.status(200).json(item);
    } catch (error) {
      if (uploadedImage?.public_id) {
        await deleteCloudinaryImage(uploadedImage.public_id);
      }

      return next(error);
    }
  }
);

// DELETE ITEM
router.delete("/:id", authMiddleware, async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid Item ID",
      });
    }

    const item = await Item.findById(id);

    if (!item) {
      return res.status(404).json({
        message: "Item not found",
      });
    }

    if (item.owner.toString() !== req.user.id) {
      return res.status(403).json({
        message: "You are not allowed to delete this Item",
      });
    }

    const imagePublicId = item.imagePublicId;

    await Item.findByIdAndDelete(id);

    if (imagePublicId) {
      await deleteCloudinaryImage(imagePublicId);
    }

    return res.status(200).json({
      message: "Item deleted successfully",
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
