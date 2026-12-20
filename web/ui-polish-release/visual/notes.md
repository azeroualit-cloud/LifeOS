# WEB-VISUAL-HOTFIX-20261220
Direct review of the web release: clean up visual inconsistencies in task editing and the Calendar month controls, and align personal event badges with the Calendar.
- Task editor: one palette for the panel and footer; contrast-safe labels and inset fields with shared padding; aligned select/date iconography; circular legacy icons replaced in this editor only. Form validation, sticky Save on mobile, and deletion confirmation preserved.
- Calendar: grouped previous/month/next controls; existing month routes and native select retained. Desktop personal-event badges keep category hues, with a quiet rounded treatment. Shift colors and compact mobile dots unchanged.
- Browser QA used the exact prior live HTML and synthetic fixtures, including dark and light themes, 320/375px and desktop. No user screenshot, private data, backend or native update.
- Uses the same stage-and-verify deployment as the original release, with the original release-note key left untouched.
