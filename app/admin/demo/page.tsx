import Link from "next/link";
import { AdminShell } from "@/components/dashboard/admin-shell";
import { buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/session";

const demos = [
  { href: "/admin/demo/author", title: "Author demo", detail: "Books, characters, story plans, clicks and sales." },
  { href: "/admin/demo/creator", title: "Creator demo", detail: "Series, posts, accounts, jobs, views and followers." },
  { href: "/admin/demo/fanvue", title: "Fanvue demo", detail: "Persona safety and separate promo / Fanvue-only posts." },
];

export default async function Page() {
  await requireAccess("/admin");
  return (
    <AdminShell
      activeHref="/admin/demo/author"
      title="Demo dashboards"
      subtitle="The same dashboard components real users see, filled with mock data."
    >
      <div className="grid max-w-5xl grid-cols-1 gap-4 md:grid-cols-3">
        {demos.map((demo) => (
          <Card key={demo.href}>
            <p className="font-heading text-lg font-semibold">{demo.title}</p>
            <p className="mt-1 text-muted">{demo.detail}</p>
            <Link href={demo.href} className={buttonStyles({ variant: "secondary", className: "mt-4" })}>
              Open {demo.title}
            </Link>
          </Card>
        ))}
      </div>
    </AdminShell>
  );
}
