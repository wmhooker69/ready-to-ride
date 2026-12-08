import mongoose from 'mongoose';

// Schema: describes what a task document looks like and which rules it must pass.
const taskSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Title is required'],
      trim: true,
      maxlength: [200, 'Title must be 200 characters or fewer'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [1000, 'Description must be 1000 characters or fewer'],
      default: '',
    },
    done: {
      type: Boolean,
      default: false,
    },
    priority: {
      type: String,
      enum: {
        values: ['low', 'medium', 'high'],
        message: 'Priority must be low, medium, or high',
      },
      default: 'medium',
    },
  },
  // Adds createdAt and updatedAt to every document automatically.
  { timestamps: true }
);

// Model: the class used to create, read, update, and delete tasks.
// Mongoose stores these in the "tasks" collection.
const Task = mongoose.model('Task', taskSchema);

export default Task;
