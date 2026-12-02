# Applying this update

1. **Back up the database** (`pg_dump`). The update adds tables and values; it does not delete data.
2. Unzip over the project, then from the project root:
   ```bash
   npm install                      # clean: no deprecation warnings
   cd backend
   npx prisma migrate deploy        # applies 20261128000000_rbac_departments
   npm run db:seed                  # makes the SEED_ADMIN account a super admin and creates the 3 departments
   npm run db:seed:resources        # optional: the verified Zambian services
   ```
3. **Give existing staff a department.** Sign in as the super admin, open People, and edit each administrator and
   responder. Until a staff account has a department it only sees cases nobody has routed.
4. Rebuild and publish the web app (`npm run build --workspace app`). Staff now sign in to `/console`.
5. Restart the backend.

## Check it once on your machine

* Sign in as the super admin: you land on the console, with no terms screen or profile setup.
* Departments: you see VSU, CYBER and CHILD.
* People: create an **administrator** for VSU. They get an email code. On the sign-in page they use "Forgot password" with that code.
* Sign in as that administrator: People only shows their department, and they cannot create another administrator (the option is not offered, and the server refuses it).
* As a survivor, press HELP: a case appears for the VSU team, and not for the Cyber or Child teams.
* Suspend a responder who holds an open case: the case returns to the queue.
