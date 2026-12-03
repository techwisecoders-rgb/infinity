# Standalone Admin Dashboard Setup

## 1. Environment Variables
Add this to `.env.local` (for local development) and to your Hostinger environment variables (for production):

```env
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
ADMIN_DASHBOARD_PASSWORD=your_strong_master_admin_password
```

## 2. Access the Dashboard
Open `/admin` in your browser and unlock it using `ADMIN_DASHBOARD_PASSWORD`.

## 3. What You Can Do From `/admin`
- **Edit Any Person Directly:** Change login email, reset passwords (syncs both Supabase Auth and `user_credentials` bcrypt hash), ban/unban accounts, edit display name, username, bio, location, website, avatar/cover URLs, contact phone/email/location, account type, verified badge, verification tier, and admin role.
- **Edit Business & Work Profiles:** Create, edit, or delete any user's Business Profile, add/edit/delete their Business Catalog Items (products/services/vacancies), and create, edit, or delete their Work Profile.
- **Delete Full Account:** Permanently purges a user from `auth.users`, `profiles`, `user_credentials`, `business_profiles`, `business_catalog_items`, `worker_profiles`, `posts`, `comments`, `likes`, `networks`, `teams`, `direct_messages`, `product_orders`, `service_orders`, `myself_items`, and all related tables.
- **Manage All Platform Tables:** View, search, create, edit JSON, and delete records across Posts, Comments, Businesses, Catalog Items, Work Profiles, Networks, Teams, Product Orders, Service Orders, Direct Messages, Reports, and Platform Settings.
