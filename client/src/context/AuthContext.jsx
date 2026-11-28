import { createContext, useContext, useEffect, useState } from "react";
import api from "../services/api.js";

const AuthContext = createContext(null);
const normalizeUser = (user) => {
  if (!user) return null;
  const role = String(user.role || "")
    .trim()
    .toLowerCase()
    .replace(/[ _-]+/g, " ");
  if (role === "admin" || role === "administrator") return { ...user, role: "admin" };
  if (role === "sales" || role === "sales executive") return { ...user, role: "sales" };
  if (role === "customer") return { ...user, role: "customer" };
  return user;
};
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    localStorage.removeItem("vo-token");
    localStorage.removeItem("vo-user");
    const handleExpiredSession = () => setUser(null);
    window.addEventListener("vo:session-expired", handleExpiredSession);
    api.get("/auth/me").then(({ data }) => setUser(normalizeUser(data.user))).catch(() => setUser(null)).finally(() => setReady(true));
    return () => window.removeEventListener("vo:session-expired", handleExpiredSession);
  }, []);
  const login = async (email, password, accountType) => {
    const { data } = await api.post("/auth/login", { email, password, accountType });
    const normalizedUser = normalizeUser(data.user);
    setUser(normalizedUser);
    return normalizedUser;
  };
  const register = async (values) => {
    const { data } = await api.post("/auth/register", values);
    const normalizedUser = normalizeUser(data.user);
    setUser(normalizedUser);
    return normalizedUser;
  };
  const logout = async () => {
    try {
      await api.post("/auth/logout");
    } catch {
    } finally {
      setUser(null);
    }
  };
  return (
    <AuthContext.Provider
      value={{ user, ready, login, register, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}
export const useAuth = () => useContext(AuthContext);
