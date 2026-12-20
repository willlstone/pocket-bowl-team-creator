# Pocket Bowl community teams

Teams that players made with the [Team Creator](https://willlstone.github.io/pocket-bowl-team-creator/) and shared. See them in the
[gallery](https://willlstone.github.io/pocket-bowl-team-creator/community.html).

**To share a team:** press SHARE TO THE GALLERY on the Team Creator's EXPORT step. A person looks at every team before it's added.

**The rules:** your own idea, with no real teams, schools, leagues, brands, logos or people, and nothing hateful, sexual or bullying.

**To report a team, or ask for yours to be taken out:** press REPORT under it in the gallery, or
[open a report](https://github.com/willlstone/pocket-bowl-team-creator/issues/new?template=report.yml).

## For the owner

1. A team comes in as an issue with the label `team`. Within a minute a comment lists every word and every player's name in it, marks
   names that may be real, and links to its pictures.
2. Happy with it? Add the label **`approved`**. It's in the gallery about five minutes later, and the issue closes itself.
   Not happy? Close the issue, with a word about why if you like.
3. To take a team out, add the label **`removed`** to its issue (its number is the team's number). To put it back, take both labels
   off and add `approved` again. A removed team is still in this branch's history.
4. Somebody who won't stop: [block them](https://github.com/settings/blocked_users), and they can't send anything here again.

`teams/index.json` is the list the gallery reads (a team's name, maker and look, never a player's name) and `teams/<number>.txt` each
team's code. `community.py` does the checking; the workflows in `.github/workflows` run it.
