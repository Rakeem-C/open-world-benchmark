import { Dashboard } from "../components/dashboard";
import { demoRows } from "../data/demo";
export default function Page() {
  return <Dashboard rows={demoRows} />;
}
