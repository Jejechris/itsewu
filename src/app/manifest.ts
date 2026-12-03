import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ITSEWU — Keuangan Pribadi & Organisasi",
    short_name: "ITSEWU",
    description: "Pencatatan dan pemantauan keuangan pribadi serta organisasi",
    start_url: "/",
    display: "standalone",
    background_color: "#F8F7F4",
    theme_color: "#0F5132",
    lang: "id",
  };
}
