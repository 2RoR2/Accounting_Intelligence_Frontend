"use client";

import { Application } from "@/features/application";
import { CollectionsPage } from "@/features/common/collections/collections-page";
import { WORKSPACE_AREA } from "@/lib/constants/routes";

export default function Page() {
  return <Application path={["workspace", "collections"]} page={(user) => <CollectionsPage base={`/${WORKSPACE_AREA[user.role]}`} />} />;
}
