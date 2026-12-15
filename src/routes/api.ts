import {
    addTypeofGoalToGoalTypeAPI, applyCardColorToAllAPI, createGoalAPI, createGoalFromTemplateAPI, createNewTypeofGoalAPI,
    deleteAllTypeofGoalAPI, deleteGoalAPI, deleteTypeofGoalOnGoalTypeAPI, getAllGoalByUserIdAPI, getAllTypeofGoalAPI,
    getGoalByIdAPI, getTypeofGoalByIdAPI, setGoalBookmarkAPI, updateGoalAPI, updateGoalAppearanceAPI, updateTypeofGoalAPI
} from 'controllers/client/apiController/apiGoalController';
import {
    loginAPI, logoutAPI, getAccountAPI, updateAccountAPI, changePasswordAPI, updateAvatarAPI, removeAvatarAPI
} from 'controllers/client/apiController/apiLoginController';
import { deleteUserAPI, getAllUserAPI, getUserByIdAPI, registerAPI, updateUserAPI } from 'controllers/client/apiController/apiUserController';
import express, { Express } from 'express';
import { checkValidJWT } from 'src/middleware/jwt.middleware';
import { authorizeRole, authorizeSelfOrAdmin } from "src/middleware/authRole.middleware";
import { notForDemo, trackDemo } from 'src/middleware/demo.middleware';
import { checkGoalOwner, checkLabelOwner } from 'src/middleware/goalOwner.middleware';
import {
    createTaskAPI, deleteTaskAPI, getAllTasksOfUserAPI, getTaskByIdOfGoal, updateStatusTask, updateTaskAPI,
    updateTaskColumn, updateTaskOrders
} from 'controllers/client/apiController/apiTaskController';
import { createColumnForGoalId, deleteColumnAPI, getAllColumnAPI, reorderColumnsAPI, updateColumnAPI } from 'controllers/client/apiController/apiColumnController';
import fileUploadMiddleware, { fileUploadFieldsMiddleware } from 'src/middleware/multer';

const router = express.Router();

const apiRoutes = (app: Express) => {
    const ownGoal = checkGoalOwner('id');        // routes with :id
    const ownGoalParam = checkGoalOwner('idGoal'); // routes with :idGoal
    const ownGoalBody = checkGoalOwner('idGoal', 'body');
    const ownLabelParam = checkLabelOwner('idTypeGoal');
    const ownLabelBody = checkLabelOwner('idTypeGoal', 'body');

    // Authentication
    router.post('/login', loginAPI);
    router.post('/logout', logoutAPI);
    router.post('/user/register', registerAPI);

    // Account (the logged-in user)
    router.get('/account', getAccountAPI);
    router.put('/account', notForDemo, updateAccountAPI);
    router.put('/account/password', notForDemo, changePasswordAPI);
    router.put('/account/avatar', notForDemo, fileUploadMiddleware('avatar', 'avatars'), updateAvatarAPI);
    router.delete('/account/avatar', notForDemo, removeAvatarAPI);

    // User (admin screens; a normal user only reaches their own record, see also /account)
    router.get('/user', authorizeRole(["ADMIN"]), getAllUserAPI);
    router.get('/user/:id', authorizeSelfOrAdmin('id'), getUserByIdAPI);
    router.put('/user/:id', authorizeSelfOrAdmin('id'), notForDemo, updateUserAPI);
    router.delete('/user/:id', authorizeRole(["ADMIN"]), deleteUserAPI);

    // Goal
    router.post('/goal', createGoalAPI);
    router.post('/goal/upload', fileUploadMiddleware('background'), createGoalAPI);
    router.post('/goal/template', createGoalFromTemplateAPI);
    router.put('/goal/appearance/all', applyCardColorToAllAPI);

    router.get('/goal', getAllGoalByUserIdAPI);
    router.get('/goal/:id', ownGoal, getGoalByIdAPI);
    router.put('/goal/:id', ownGoal, fileUploadMiddleware('background'), updateGoalAPI);
    router.delete('/goal/:id', ownGoal, deleteGoalAPI);
    router.put('/goal/:id/bookmark', ownGoal, setGoalBookmarkAPI);
    router.put('/goal/:id/appearance', ownGoal, fileUploadFieldsMiddleware(['cardImage', 'boardImage']), updateGoalAppearanceAPI);

    // Type of Goal (labels): private to each user
    router.get('/type-of-goal', getAllTypeofGoalAPI);
    router.get('/type-of-goal/:idGoal', ownGoalParam, getTypeofGoalByIdAPI);
    router.post('/type-of-goal/:idGoal', ownGoalParam, createNewTypeofGoalAPI);
    router.put('/type-of-goal/:idTypeGoal', ownLabelParam, updateTypeofGoalAPI);
    router.delete('/type-of-goal', ownGoalBody, ownLabelBody, deleteTypeofGoalOnGoalTypeAPI);
    router.delete('/type-of-goal/:idTypeGoal', ownLabelParam, deleteAllTypeofGoalAPI);
    router.post('/goal/update/type-of-goal', ownGoalBody, ownLabelBody, addTypeofGoalToGoalTypeAPI);

    // Task
    router.get('/task', getAllTasksOfUserAPI);
    router.get('/goal/:idGoal/task', ownGoalParam, getTaskByIdOfGoal);
    router.put('/goal/:idGoal/task/reorder', ownGoalParam, updateTaskOrders);
    router.put('/goal/:idGoal/task/:idTask/status', ownGoalParam, updateStatusTask);
    router.put('/goal/:idGoal/task/:idTask/move', ownGoalParam, updateTaskColumn);
    router.post('/goal/:idGoal/task', ownGoalParam, createTaskAPI);
    router.put('/goal/:idGoal/task/:idTask', ownGoalParam, updateTaskAPI);
    router.delete('/goal/:idGoal/task/:idTask', ownGoalParam, deleteTaskAPI);

    // Column (lists of a goal)
    router.get('/goal/:idGoal/column', ownGoalParam, getAllColumnAPI);
    router.post('/goal/:idGoal/column', ownGoalParam, createColumnForGoalId);
    router.put('/goal/:idGoal/column/reorder', ownGoalParam, reorderColumnsAPI);
    router.delete('/goal/:idGoal/column/:idColumn', ownGoalParam, deleteColumnAPI);
    router.put('/goal/:idGoal/column/:idColumn', ownGoalParam, updateColumnAPI);

    app.use('/api', checkValidJWT, trackDemo, router);
}

export default apiRoutes;
