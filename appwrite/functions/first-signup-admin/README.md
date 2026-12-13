# first-signup-admin

Appwrite Function (`first-signup-admin`, Node 22) triggered by `users.*.create`.
While the owner is the only admin, it gives the next new user the `admin` label.
Once a second admin exists it does nothing. Disable or delete it in
Appwrite → Functions when it's no longer needed.
