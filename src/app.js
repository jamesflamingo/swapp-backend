
const express = require("express");
const cors = require("cors");

const indexRouter = require("./routes/index.routes");
const authRouter = require("./routes/auth.routes");
const usersRouter = require("./routes/users.routes");
const itemsRouter = require("./routes/items.routes");
const servicesRoutes = require("./routes/services.routes");
const requestsRoutes = require("./routes/request.routes");
const commentsRouter = require("./routes/comments.routes");

const app = express();

// MIDDLEWARES
app.use(
  cors({
    origin: [
      "http://localhost:5173",
      "http://localhost:5174",
      "http://localhost:5175",
      "https://swapp-frontend-ten.vercel.app",
    ],
  })
);

app.use(express.json());

// ROUTES
app.use("/", indexRouter);
app.use("/auth", authRouter);
app.use("/api/users", usersRouter);
app.use("/api/items", itemsRouter);
app.use("/api/services", servicesRoutes);
app.use("/api/requests", requestsRoutes);
app.use("/api/items/:itemId/comments", (req, res, next) => {
  req.itemType = "Item";
  next();
}, commentsRouter);
app.use("/api/services/:itemId/comments", (req, res, next) => {
  req.itemType = "Service";
  next();
}, commentsRouter);
app.use("/api/requests/:itemId/comments", (req, res, next) => {
  req.itemType = "Request";
  next();
}, commentsRouter);

// CENTRALIZED ERROR HANDLING
app.use((error, req, res, next) => {
  console.error(error);

  res.status(error.status || 500).json({
    message: error.message || "Internal server error",
  });
});

module.exports = app;
