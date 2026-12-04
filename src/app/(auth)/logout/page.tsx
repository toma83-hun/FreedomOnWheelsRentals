import { logout } from "../actions";
export const metadata = { title: "Sign out" };
export default function Logout() {
  return (
    <form action={logout} className="space-y-4 text-center">
      <h1 className="text-2xl font-semibold text-forest-900">Sign out?</h1>
      <button className="btn btn-dark w-full">Sign out</button>
    </form>
  );
}
