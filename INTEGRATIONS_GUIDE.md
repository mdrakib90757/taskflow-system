# TaskFlow — External Task Tool Integrations Guide

এই গাইডে **Trello, Asana, Jira, Monday.com, ClickUp** ইন্টিগ্রেশন কীভাবে কাজ করে তা সহজভাবে ব্যাখ্যা করা হয়েছে।

---

## ১. Multi-User আর্কিটেকচার (সব ইউজার কীভাবে ব্যবহার করবে?)
- `.env` ফাইলে থাকা `CLIENT_ID`, `CLIENT_SECRET`, `TRELLO_API_KEY` হলো **আপনার TaskFlow অ্যাপের পরিচয়পত্র**।
- আপনার সাইটে যেকোনো ইউজার (যেকোনো ইমেইল দিয়ে) লগইন করে **Connect** বাটনে ক্লিক করলে সে **তার নিজের** Trello/Asana/Jira অ্যাকাউন্টে লগইন করবে।
- প্রতিটি ইউজারের `access_token` ডাটাবেজের `task_integrations` টেবিলে তার নিজস্ব `user_id`-র সাথে সেভ থাকে।

---

## ২. OAuth 2.0 ফ্লো (১-ক্লিক কানেকশন)
1. **Start (`GET /integrations/{provider}/oauth/start`):**
   - ইউজার **Connect** বাটনে ক্লিক করলে ব্যাকএন্ড `.env` থেকে `CLIENT_ID` ও `Callback URL` নিয়ে অফিশিয়াল OAuth লিংক তৈরি করে।
2. **User Approval:**
   - ব্রাউজার ওই প্ল্যাটফর্মের পেজে যায়, ইউজার **Allow** ক্লিক করে।
3. **Callback (`GET /integrations/{provider}/oauth/callback`):**
   - প্ল্যাটফর্ম একটি `code` দিয়ে ব্যাকএন্ডে ফেরত পাঠায়। ব্যাকএন্ড `code` + `CLIENT_SECRET` দিয়ে আসল `access_token` নিয়ে `task_integrations` টেবিলে সেভ করে।
   - *(Trello-র ক্ষেত্রে `#token=...` ফ্রন্টএন্ডে আসে এবং ফ্রন্টএন্ড `POST /integrations` দিয়ে সেভ করে।)*

---

## ৩. Multi-Task Sync (`POST /integrations/{provider}/sync`)
- ফ্রন্টএন্ডে ইউজার চেকবক্স দিয়ে **১টি বা একাধিক (যেমন ১০টি) টাস্ক** সিলেক্ট করতে পারে।
- **Send** বাটনে ক্লিক করলে `task_ids: [1, 2, 3, ...]` ব্যাকএন্ডে যায়।
- ব্যাকএন্ড ডাটাবেজ থেকে ওই ইউজারের `access_token` নিয়ে প্রতিটি টাস্কের জন্য টার্গেট প্ল্যাটফর্মের API-তে (`api.trello.com`, `app.asana.com`, `atlassian.net`, `api.monday.com`, `api.clickup.com`) রিকোয়েস্ট পাঠিয়ে টাস্ক তৈরি করে।

---

## ৪. প্রয়োজনীয় `.env` ভেরিয়েবল ও Callback URL
```env
FRONTEND_URL=http://localhost:5173
BACKEND_URL=http://127.0.0.1:8000

TRELLO_API_KEY=...
ASANA_CLIENT_ID=...
ASANA_CLIENT_SECRET=...
JIRA_CLIENT_ID=...
JIRA_CLIENT_SECRET=...
MONDAY_CLIENT_ID=...
MONDAY_CLIENT_SECRET=...
CLICKUP_CLIENT_ID=...
CLICKUP_CLIENT_SECRET=...
```
- **Trello Allowed Origins:** `http://localhost:5173` এবং `https://frontend-lake-xi-90.vercel.app`
- **OAuth Callback URL (Asana/Jira/Monday/ClickUp):** `{BACKEND_URL}/integrations/{provider}/oauth/callback`
