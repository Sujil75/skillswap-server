import express from 'express'
import dotenv from 'dotenv'
import cors from 'cors'
import mongoose from 'mongoose'
import jwt from 'jsonwebtoken'

dotenv.config()
const app = express()

const PORT  = process.env.PORT
app.use(express.json())
app.use(cors())

// Connecting DB
mongoose.connect(process.env.MONGO_URI)
.then(() => console.log('Connected to MongoDB Compass'))
.catch(err => console.log('Connection error: ', err.message))

// Schemas and Models
// User 
const userSchema = new mongoose.Schema({
    name: String,
    username: {type: String, required: true, unique: true},
    email: {type: String, required: true, unique: true},
    password: {type: String, required: true},
    bio: String,
    skills: [{type: mongoose.Schema.Types.ObjectId, ref: 'Skills', default: null}],
})
const UserModel = mongoose.model("User", userSchema)

// Skills
const skillsSchema = new mongoose.Schema({
    user: {type: mongoose.Schema.Types.ObjectId, ref: 'User'},
    title: String,
    description: String,
    category: [String],
    level: String,
    comment: [{type: mongoose.Schema.Types.ObjectId, ref: 'Comment', default: null}],
    rating: Number,
    created_at: {type: Date, default: Date.now},
})
const SkillsModel = mongoose.model("Skills", skillsSchema)

// Comments
const commentSchema = new mongoose.Schema({
    skill_post: {type: mongoose.Schema.Types.ObjectId, ref: 'Skills'},
    user: {type: mongoose.Schema.Types.ObjectId, ref: 'User'},
    content: String,
    created_at: {type: Date, default: Date.now},
})
const CommentModel = mongoose.model("Comment", commentSchema)

// middleware
const verifyToken = (req, res, next) => {
    const token = req.headers.authorization?.replace("Bearer ", "")
    if (!token) return res.status(401).json("No token provided")

    jwt.verify(token, process.env.SECRET_KEY, (err, decoded) => {
        if (err) return res.status(401).json("Invalid Token")
        req.user = decoded
        next()
    })
}

// Routes
// Register Route
app.post('/api/auth/signup', async (req, res) => {
    try {
        const {email} = req.body
        
        if (await UserModel.findOne({email})) return res.status(401).json({message: "Email already exists"})
        
        const user = await UserModel.create(req.body)

        const token = jwt.sign({id: user.id, username: user.username, email: user.email}, process.env.SECRET_KEY, {expiresIn: '1h'})

        res.status(200).json({user, token})
    }catch (err) {
        res.status(200).json({message: err.message})
    }
})

// Login Route
app.post('/api/auth/login', async (req, res) => {
    try {
        const {username, email, password} = req.body
        const user = await UserModel.findOne({email, username})

        if (!user) return res.status(401).json({message: "User not found"})
        if (password != user.password) return res.status(400).json({message: "Invalid Password"})

        const token = jwt.sign({id: user.id}, process.env.SECRET_KEY, {expiresIn: '1h'})

        res.status(200).json({user, token})
    }catch(err) {
        res.status(500).json({message: err.message})
    }
})

// Skills Route
app.get('/api/skills', verifyToken, async (req, res) => {
    try {
        const skills = await SkillsModel.find()
        res.status(200).json({skills})
    }catch (err) {
        res.status(500).json({message: err.message})
    }
})

app.post('/api/skills', verifyToken, async (req, res) => {
    // user: {type: mongoose.Schema.Types.ObjectId, ref: 'User'},
    // title: String,
    // description: String,
    // category: String,
    // level: String,
    // comment: [{type: mongoose.Schema.Types.ObjectId, ref: 'Comment', default: null}],
    // rating: Number
    try {
        const {title, description, category, level, rating} = req.body

        const skills = await SkillsModel.create({
            user: req.user.id,
            title,
            description,
            category,
            level,
            rating,
            comment: req.comment
        })

        await UserModel.findByIdAndUpdate(req.user.id, {$push: {skills: skills._id}}, {new: true})
        
        res.status(200).json(`${skills.title} is added as a skill`)
    }catch (err) {
        res.status(500).json({message: err.message})
    }
})
// Search, Filter and id
app.get('/api/skills/search', verifyToken, async (req, res) => {
    const searchItem = req.query.query || ""

    if (!searchItem) return res.status(400).json({message: "Required Search Query"})
    
    try {
        const skills = await SkillsModel.find({
            title: {$regex: searchItem.trim(), $options: "i"}
        })

        res.status(200).json(skills)
    }catch (err) {
        res.status(500).json({message: err.message})
    }
})

app.get('/api/skills/filter', verifyToken, async (req, res) => {
    let category = req.query.category || ""
    category = category.trim()

    let level = req.query.level || ""
    level = level.trim()

    try {
        const search = await SkillsModel.find({
            category: {$regex: category, $options: "i"},
            level: {$regex: level, $options: "i"}
        })

        res.status(200).json(search)
    }catch (err) {
        res.status(500).json({message: err.message})
    }
})

app.get('/api/skills/sort', verifyToken, async (req, res) => {
    const sortBy = req.query.by || ""

    let sortCriteria = {}
    if (sortBy === 'rating') {
        sortCriteria = {rating: -1}
    }else if  (sortBy === 'date') {
        sortCriteria = {createdAt: -1}
    }else {
        sortCriteria = {createdAt: -1}
    }

    try {
        const sortedSkills = await SkillsModel.find({}).sort(sortCriteria)

        res.status(200).json(sortedSkills)
    }catch (err) {
        res.status(500).json({message: err.message})
    }
})

app.get('/api/stats/skills', verifyToken, async (req, res) => {
    const userId = req.user.id
    try {
        // for timeline chart
        const userSkills = await SkillsModel.find({user: userId}).sort({createdAt: -1})

        // Aggregate to calculate skill count by category
        const skillByCategory = await SkillsModel.aggregate([{$match: {user: new mongoose.Types.ObjectId(userId)}}, {$group: {_id: "$category", count: {$sum: 1}}}, {$sort: {count: -1}}])

        // Aggregate to calculate overall avg rating
        const overallAvgRating = await SkillsModel.aggregate([{$match: {user: new mongoose.Types.ObjectId(userId)}}, {$group: {_id: null, avgRating: {$avg: "$rating"}, totalPass: {$sum: 1}}}])

        // For Recharts
        const statsData = {
            skills: userSkills,
            skillByCategory: skillByCategory,
            overallStatus: overallAvgRating[0] || {avgRating: 0, totalPass: 0}
        }
        
        res.status(200).json(statsData)
    }catch (err) {
        res.status(500).json({message: err.message})
    }
})

app.post('/api/skills/:id/comment', verifyToken, async (req, res) => {
    // skill_post: {type: mongoose.Schema.Types.ObjectId, ref: 'Skills'},
    // user: {type: mongoose.Schema.Types.ObjectId, ref: 'User'},
    // content: String,
    // created_at: Date,

    const skillId = req.params.id
    
    try {
        const newComment = await CommentModel.create({
            skill_post: skillId,
            user: req.user.id,
            content: req.body.content
        })

        await SkillsModel.findByIdAndUpdate(skillId, {$push: {comment: newComment._id}}, {new: true})

        res.status(200).json({message: "Comment Created"})
    }catch (err) {
        res.status(500).json({message: err.message})
    }
})

app.get('/api/skills/:id/comments', async (req, res) => {
    const skillsId = req.params.id

    try {
        const comment = await CommentModel.find({skill_post: skillsId})

        res.status(200).json(comment)
    }catch (err) {
        res.status(500).json({message: err.message})
    }
})

app.delete('/api/comments/:id', async (req, res) => {
    const commentId = req.params.id

    try {
        await CommentModel.findByIdAndDelete(commentId)

        res.status(200).json({message: "Comment Deleted"})
    }catch (err) {
        res.status(500).json({message: err.message})
    }
})

app.get('/api/users/:id/skills', async (req, res) => {
    const userId = req.params.id

    if (!userId) return res.status(400).json({message: "Invalid User"})

    try {
        const userSkills = await SkillsModel.find({user: userId}).sort({createdAt: -1})

        res.status(200).json(userSkills)
    }catch (err) {
        res.status(500).json({message: err.message})
    }
})

app.get('/api/skills/:id', verifyToken, async (req, res) => {
    try {
        const userSkill = await SkillsModel.findById(req.params.id).populate("comment")

        if (!userSkill) return res.status(404).json({message: "Skill not found"})

        res.status(200).json(userSkill)
    }catch (err) {
        res.status(500).json({message: err.message})
    }
})

app.put('/api/skills/:id', verifyToken, async (req, res) => {
    try {
        const skill = await SkillsModel.findById(req.params.id)
        if (!skill) return res.status(400).json({message: "No such skill found"})

        const updateSkill = await SkillsModel.findByIdAndUpdate(req.params.id, req.body, {new: true})

        res.status(200).json(updateSkill)
    }catch (err) {
        res.status(500).json({message: err.message})
    }
})

app.delete('/api/skills/:id', verifyToken, async (req, res) => {
    const skillId = req.params.id
    console.log(skillId)

    try {
        await SkillsModel.findByIdAndDelete(skillId)

        await UserModel.findByIdAndUpdate(req.user.id, {$pull: {skills: skillId}})

        res.status(200).json("Skill Deleted")
    }catch (err) {
        res.status(500).json({message: err.message})
    }
})


app.listen(PORT, () => {
    console.log(`Server is running on port: http://localhost:${PORT}`)
})