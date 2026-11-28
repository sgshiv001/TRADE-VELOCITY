"use client";

import dynamic from "next/dynamic";
import WorkspaceLoading from "../../../frontend/src/WorkspaceLoading";

const WorkspaceClient = dynamic(() => import("./WorkspaceClient"), {
  ssr: false,
  loading: () => <WorkspaceLoading />,
});
export default WorkspaceClient;
