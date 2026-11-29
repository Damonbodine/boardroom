"use client";
import { useMutation, useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import { RoleGuard } from "@/components/role-guard";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const ROLES = ["Admin", "BoardMember", "Staff"] as const;
type Role = (typeof ROLES)[number];

function UsersAdmin() {
  const users = useQuery(api.users.list, {});
  const me = useQuery(api.users.getCurrent, {});
  const updateUser = useMutation(api.users.update);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-bold text-primary">Users</h1>
        <p className="text-sm text-muted-foreground">
          New sign-ups wait here as inactive Board Members until you activate them.
        </p>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Email</TableHead>
            <TableHead>Role</TableHead>
            <TableHead>Access</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(users ?? []).map((u) => {
            const isMe = u._id === me?._id;
            return (
              <TableRow key={u._id}>
                <TableCell className="font-medium">{u.name}</TableCell>
                <TableCell>{u.email}</TableCell>
                <TableCell>
                  {isMe ? (
                    <Badge variant="outline">{u.role}</Badge>
                  ) : (
                    <select
                      aria-label={`Role for ${u.name}`}
                      className="h-8 rounded-md border bg-background px-2 text-sm"
                      value={u.role}
                      onChange={(e) => updateUser({ userId: u._id, role: e.target.value as Role }).catch(console.error)}
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  )}
                </TableCell>
                <TableCell>
                  {isMe ? (
                    "Active"
                  ) : (
                    <Button
                      size="sm"
                      variant={u.isActive ? "outline" : "default"}
                      onClick={() =>
                        updateUser({ userId: u._id, status: u.isActive ? "inactive" : "active" }).catch(console.error)
                      }
                    >
                      {u.isActive ? "Deactivate" : "Activate"}
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

export default function UsersAdminPage() {
  return (
    <RoleGuard allowedRoles={["Admin"]}>
      <UsersAdmin />
    </RoleGuard>
  );
}
