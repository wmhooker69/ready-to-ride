import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext.jsx';
import ProtectedRoute from './auth/ProtectedRoute.jsx';
import Login from './pages/Login.jsx';
import Signup from './pages/Signup.jsx';
import Tasks from './pages/Tasks.jsx';
import Items from './pages/Items.jsx';
import BikeList from './pages/BikeList.jsx';
import NewBike from './pages/NewBike.jsx';
import EditBike from './pages/EditBike.jsx';

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          {/* Public */}
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />

          {/* Logged in only: without a token these go to /login. */}
          <Route element={<ProtectedRoute />}>
            <Route path="/bikes" element={<BikeList />} />
            <Route path="/bikes/new" element={<NewBike />} />
            <Route path="/bikes/:id/edit" element={<EditBike />} />
            <Route path="/tasks" element={<Tasks />} />
            <Route path="/items" element={<Items />} />
          </Route>

          <Route path="*" element={<Navigate to="/bikes" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
