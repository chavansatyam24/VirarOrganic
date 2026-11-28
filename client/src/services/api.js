import axios from "axios";

const api = axios.create({
  baseURL:
    import.meta.env.VITE_API_URL ||
    (import.meta.env.PROD ? "/api" : "http://localhost:5000/api"),
  withCredentials: true,
});
let refreshPromise;

api.interceptors.request.use((config) => {
  const csrf = document.cookie
    .split("; ")
    .find((cookie) => cookie.startsWith("vo_csrf="))
    ?.slice("vo_csrf=".length);
  if (
    csrf &&
    !["get", "head", "options"].includes((config.method || "get").toLowerCase())
  )
    config.headers["X-CSRF-Token"] = decodeURIComponent(csrf);
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const request = error.config;
    const path = request?.url || "";
    const isSessionRoute = [
      "/auth/login",
      "/auth/register",
      "/auth/refresh",
      "/auth/logout",
    ].some((route) => path.includes(route));
    if (
      error.response?.status !== 401 ||
      !request ||
      request.__retried ||
      isSessionRoute
    )
      return Promise.reject(error);
    request.__retried = true;
    try {
      refreshPromise ||= api.post("/auth/refresh").finally(() => {
        refreshPromise = undefined;
      });
      await refreshPromise;
      return api(request);
    } catch (refreshError) {
      window.dispatchEvent(new Event("vo:session-expired"));
      return Promise.reject(refreshError);
    }
  },
);

export default api;
