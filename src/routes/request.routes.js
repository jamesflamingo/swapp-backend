const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();

const Request = require("../models/Request");
const authMiddleware = require("../middleware/auth.middleware");
const { upload } = require("../middleware/upload.middleware");
const cloudinary = require("../config/cloudinary.config");

// Upload image to Cloudinary
const uploadToCloudinary = async (fileBuffer, originalName) => {
  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: "swapp/requests",
        resource_type: "image",
      },
      (error, result) => {
        if (error) {
          reject(error);
        } else {
          resolve(result);
        }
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

// GET ALL REQUESTS
router.get("/", async (req, res, next) => {
  try {
    const requests = await Request.find().populate("owner", "name");

    return res.status(200).json(requests);
  } catch (error) {
    return next(error);
  }
});

// GET REQUEST BY ID
router.get("/:id", async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid Request ID"
      });
    }

    const request = await Request.findById(id).populate("owner", "name");

    if (!request) {
      return res.status(404).json({
        message: "Request not found"
      });
    }

    return res.status(200).json(request);
  } catch (error) {
    return next(error);
  }
});

// UPLOAD REQUEST PHOTO
router.post("/:id/photo", authMiddleware, upload.single("image"), async (req, res, next) => {
  let uploadedImage = null;

  try {
    if (!req.file) {
      return res.status(400).json({
        message: "Please select an image"
      });
    }

    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid Request ID"
      });
    }

    const request = await Request.findById(id);

    if (!request) {
      return res.status(404).json({
        message: "Request not found"
      });
    }

    if (request.owner.toString() !== req.user.id) {
      return res.status(403).json({
        message: "You are not allowed to edit this Request"
      });
    }

    uploadedImage = await uploadToCloudinary(req.file.buffer, req.file.originalname);

    const previousImagePublicId = request.imagePublicId;

    request.imageUrl = uploadedImage.secure_url;
    request.imagePublicId = uploadedImage.public_id;

    await request.save();

    if (previousImagePublicId) {
      await deleteCloudinaryImage(previousImagePublicId);
    }

    return res.status(200).json({
      message: "Request photo uploaded successfully",
      request
    });
  } catch (error) {
    if (uploadedImage?.public_id) {
      await deleteCloudinaryImage(uploadedImage.public_id);
    }

    return next(error);
  }
});

// DELETE REQUEST PHOTO
router.delete("/:id/photo", authMiddleware, async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid Request ID"
      });
    }

    const request = await Request.findById(id);

    if (!request) {
      return res.status(404).json({
        message: "Request not found"
      });
    }

    if (request.owner.toString() !== req.user.id) {
      return res.status(403).json({
        message: "You are not allowed to edit this Request"
      });
    }

    const imagePublicId = request.imagePublicId;

    request.imageUrl = "";
    request.imagePublicId = "";

    await request.save();

    if (imagePublicId) {
      await deleteCloudinaryImage(imagePublicId);
    }

    return res.status(200).json({
      message: "Request photo deleted successfully",
      request
    });
  } catch (error) {
    return next(error);
  }
});

// CREATE REQUEST
router.post("/", authMiddleware, upload.single("image"), async (req, res, next) => {
  let uploadedImage = null;

  try {
    const { title, description, category, location, status } = req.body;

    if (req.file) {
      uploadedImage = await uploadToCloudinary(req.file.buffer, req.file.originalname);
    }

    const newRequest = await Request.create({
      title,
      description,
      category,
      location,
      status,
      imageUrl: uploadedImage?.secure_url || "",
      imagePublicId: uploadedImage?.public_id || "",
      owner: req.user.id
    });

    return res.status(201).json(newRequest);
  } catch (error) {
    if (uploadedImage?.public_id) {
      await deleteCloudinaryImage(uploadedImage.public_id);
    }

    return next(error);
  }
});

// UPDATE REQUEST
router.put("/:id", authMiddleware, upload.single("image"), async (req, res, next) => {
  let uploadedImage = null;

  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid Request ID"
      });
    }

    const request = await Request.findById(id);

    if (!request) {
      return res.status(404).json({
        message: "Request not found"
      });
    }

    if (request.owner.toString() !== req.user.id) {
      return res.status(403).json({
        message: "You are not allowed to edit this Request"
      });
    }

    const { title, description, category, location, status } = req.body;

    if (title !== undefined) request.title = title;
    if (description !== undefined) request.description = description;
    if (category !== undefined) request.category = category;
    if (location !== undefined) request.location = location;
    if (status !== undefined) request.status = status;

    if (req.file) {
      uploadedImage = await uploadToCloudinary(req.file.buffer, req.file.originalname);
      const previousImagePublicId = request.imagePublicId;
      request.imageUrl = uploadedImage.secure_url;
      request.imagePublicId = uploadedImage.public_id;
      
      if (previousImagePublicId) {
        await deleteCloudinaryImage(previousImagePublicId);
      }
    }

    const updatedRequest = await request.save();

    return res.status(200).json(updatedRequest);
  } catch (error) {
    if (uploadedImage?.public_id) {
      await deleteCloudinaryImage(uploadedImage.public_id);
    }

    return next(error);
  }
});

// DELETE REQUEST
router.delete("/:id", authMiddleware, async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid Request ID"
      });
    }

    const request = await Request.findById(id);

    if (!request) {
      return res.status(404).json({
        message: "Request not found"
      });
    }

    if (request.owner.toString() !== req.user.id) {
      return res.status(403).json({
        message: "You are not allowed to delete this Request"
      });
    }

    if (request.imagePublicId) {
      await deleteCloudinaryImage(request.imagePublicId);
    }

    await Request.findByIdAndDelete(id);

    return res.status(200).json({
      message: "Request deleted successfully"
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;