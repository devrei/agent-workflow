import DemoExperience from "../components/demo/DemoExperience.js";
import { buildPageMetadata } from "../../lib/site.js";

export const metadata = buildPageMetadata({
  title: "Live demo",
  description: "Run the observable Agent Toolbench workflow with fictional business data.",
  path: "demo/",
});

export default function DemoPage() {
  return <DemoExperience />;
}
