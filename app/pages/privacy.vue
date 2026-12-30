<script setup lang="ts">
const description = 'How Pyco handles data and protects the privacy of visitors to pyco.ai and users of the Pyco dashboard.'

useSeoMeta({
  title: 'Privacy',
  description,
  ogTitle: 'Privacy',
  ogDescription: description,
})

const updated = 'December 2026'

const sections: { heading: string; body: string }[] = [
  {
    heading: 'What we collect',
    body: 'If you create an account on the Pyco dashboard, we keep your email address, the name you give us (optional), the dates you signed up and last signed in, and, if you join the dashboard waitlist, the date you joined. The waitlist (your email, name and that date) is kept on Netlify, our hosting provider. Your password is held by our sign-in provider in hashed form; we never see it. The public pages of this site collect nothing: no forms, no analytics, and no tracking scripts.',
  },
  {
    heading: 'Your projects',
    body: 'Projects, designs, model files you upload, measured times, images and anything else you enter in the dashboard are saved to your account, so they follow you to any browser where you sign in. They are stored on Netlify, our hosting provider, and a working copy is kept in your browser. Only you can open them. To predict times, the graph of a model file (never your data) is also sent to our prediction service on Render, which keeps nothing after it answers. Deleting a project removes it from your account. Files you export are saved to your device.',
  },
  {
    heading: 'Cookies',
    body: 'When you sign in, two cookies keep you signed in: nf_jwt and nf_refresh. They are used only for sign-in and are removed when you sign out. We set no other cookies, and none on the public pages.',
  },
  {
    heading: 'Emails we send',
    body: 'We send account emails only: confirming your address, resetting your password, or an invitation you were sent. They come from our sign-in provider. We do not send newsletters or marketing.',
  },
  {
    heading: 'Server logs',
    body: 'Our hosting provider may keep short-lived request logs, including IP address, user agent, and the URL requested, as a normal part of serving and protecting the site. We do not use those logs to build a profile of you, and we do not combine them with anything else.',
  },
  {
    heading: 'If you email us',
    body: 'We receive whatever you send, including your address, and keep it so we can reply and keep track of the conversation. We do not add you to a mailing list and we do not pass it on.',
  },
  {
    heading: 'Third parties',
    body: 'Netlify hosts this site, runs sign-in for the dashboard and stores your saved projects, so it processes them on our behalf. We do not sell or share personal information with anyone else. We have no advertising partners and run no third-party scripts.',
  },
  {
    heading: 'Keeping and deleting your data',
    body: 'We keep your account until you ask us to delete it. Write to the address below and we will delete your account, its details and its saved projects. You can delete any project yourself at any time.',
  },
  {
    heading: 'Your rights',
    body: 'If you are in the EU, UK, or California, you have the right to ask what personal information we hold about you, to have it corrected, and to have it deleted. Write to the address below and we will answer promptly.',
  },
  {
    heading: 'Changes',
    body: 'If this policy changes we will update the date at the top. Material changes to what we collect will be described here rather than made quietly.',
  },
]
</script>

<template>
  <main class="privacy">
    <StrokeField scene="straight" />
    <div class="lane lane-slim" data-lane />

    <div class="column prose-column">
      <h1 class="title">Privacy</h1>
      <p class="muted">Last updated {{ updated }}</p>
    </div>

    <div class="policy">
      <section v-for="s in sections" :key="s.heading">
        <h2>{{ s.heading }}</h2>
        <p>{{ s.body }}</p>
      </section>

      <section>
        <h2>Contact</h2>
        <p>
          Questions about this policy go to
          <a href="mailto:seth@pyco.ai">seth@pyco.ai</a>.
        </p>
      </section>
    </div>
  </main>
</template>
