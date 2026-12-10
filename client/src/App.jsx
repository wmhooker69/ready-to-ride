import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import Login from './pages/Login.jsx';
import Signup from './pages/Signup.jsx';
import Tasks from './pages/Tasks.jsx';
import Items from './pages/Items.jsx';
import Bikes from './pages/Bikes.jsx';
import NewBike from './pages/NewBike.jsx';
import EditBike from './pages/EditBike.jsx';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/bikes" element={<Bikes />} />
        <Route path="/bikes/new" element={<NewBike />} />
        <Route path="/bikes/:id/edit" element={<EditBike />} />
        <Route path="/tasks" element={<Tasks />} />
        <Route path="/items" element={<Items />} />
        <Route path="*" element={<Navigate to="/bikes" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
