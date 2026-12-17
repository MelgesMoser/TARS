import React from "react";
import { createRoot } from "react-dom/client";
import TarsApp from "./TarsApp.jsx";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <TarsApp />
  </React.StrictMode>,
);
