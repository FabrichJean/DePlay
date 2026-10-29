// Réponses du faux shell SSH (deploy/honeypot/honeypot.mjs). Jamais la vraie sortie d'une commande : un texte, rien n'est
// exécuté, zéro risque. Module pur et testé seul (tests/honeypot-jokes.test.mjs), sans accès au système.
//
// Trois paliers selon le nombre de commandes déjà tapées dans la session : d'abord un avertissement qui garde un ton calme
// (pour ne pas faire fuir trop vite), puis ça se fait plus insistant, puis ça devient franchement absurde. Quelques commandes
// très courantes chez les robots ont une réplique dédiée, ajoutée avant le palier.

const SPECIFIC = [
  [/^whoami\s*$/i, () => 'root (honorary title: everyone who types this gets it; the sentinel still knows better).'],
  [/^id\s*$/i, () => 'uid=0(root) gid=0(nice-try) groups=0(we-see-you),1000(seriously-hi)'],
  [/^pwd\s*$/i, () => '/home/please-reconsider-your-choices'],
  [/^ls\b/i, () => 'definitely-not-a-trap.txt  readme-for-attackers.md  your-ip-is-logged.txt  nothing-of-value.zip'],
  // Ces deux-là sont des commandes de reconnaissance technique (un robot peut décider de poursuivre ou non selon ce
  // qu'elles renvoient) : contrairement au reste, leur sortie reste plate et crédible, sans aucun indice. L'avertissement
  // qui suit en dessous (TIER_A/B/C) reste la seule chose qui laisse deviner la supercherie.
  [/^cat\s+\/etc\/passwd/i, () => 'root:x:0:0:root:/root:/bin/bash\ndaemon:x:1:1:daemon:/usr/sbin:/usr/sbin/nologin\nbin:x:2:2:bin:/bin:/usr/sbin/nologin\nsys:x:3:3:sys:/dev:/usr/sbin/nologin\nsshd:x:105:65534::/run/sshd:/usr/sbin/nologin\nubuntu:x:1000:1000:Ubuntu:/home/ubuntu:/bin/bash'],
  [/^(uname|cat\s+\/etc\/os-release)/i, () => 'Linux vps 6.8.0-49-generic #49-Ubuntu SMP PREEMPT_DYNAMIC Thu Oct 10 10:00:00 UTC 2026 x86_64 GNU/Linux'],
  [/^history\s*$/i, () => '  1  ls\n  2  whoami\n  3  sudo rm -rf / --no-preserve-root\n  4  sudo rm -rf / --no-preserve-root (again, somehow)\n  5  man how-to-hack\n  6  echo it worked?\n  7  cry'],
  [/wget|curl/i, () => 'Downloading more problems... [###-------] 12% ... connection refused by the universe.'],
  [/rm\s+-rf/i, () => 'Deleting the mainframe... deleting your dignity... deleted. (Nothing actually happened. Nice try.)'],
  [/\bsudo\b/i, () => '[sudo] password for root: ✗ Incorrect. (There was never a chance.)'],
  [/\bpasswd\b/i, () => 'New password: ********\nRetype new password: ********\npasswd: updated successfully for user your-reputation (it did not improve).'],
  [/^(ps|top|htop)\b/i, () => 'PID   COMMAND\n   1   your-poor-life-choices\n  42   the-sentinel-watching-you'],
]

const TIER_A = [
  'Warning: this shell is decorative. Please admire it from a safe distance.',
  'Notice: you are now officially a guest. Guests do not get root. Guests get noted.',
  'Heads up: every keystroke here is written down by a very patient logbook.',
]
const TIER_B = [
  'Second warning: the sentinel has started a folder just for you.',
  'This is the part where a real attacker gets suspicious. Are you a real attacker?',
  `Fun fact: this many commands in, and still not a single real file touched.`,
  'Your session has been added to tonight’s bedtime reading for the admin.',
  'A for effort. Z for the grade on this attempt.',
]
const TIER_C = [
  'ERROR 418: I’m a teapot, and so is this shell.',
  'SYSTEM NOTICE: reality.exe has stopped responding. Please believe harder.',
  'Connection quality: 1 visitor, 0 systems harmed, infinite patience remaining.',
  'You have reached the end of the maze. There is no prize. There is only logging.',
  'This shell now speaks only in riddles. The answer is always: you are still not root.',
  'Somewhere, a very tired admin just smiled at your command history.',
]

const GLITCH = { a: '4', e: '3', i: '1', o: '0', s: '$' }

/** Remplace quelques lettres par des symboles proches : un petit effet « ça déraille », jamais sur tout le texte d'un coup */
export function glitch(text, rate = 0.14) {
  return [...text].map((ch) => {
    const low = ch.toLowerCase()
    if (!GLITCH[low] || Math.random() >= rate) return ch
    return ch === low ? GLITCH[low] : GLITCH[low].toUpperCase()
  }).join('')
}

/**
 * Réponse à une commande tapée dans le faux shell. `count` : combien de commandes dans cette session (1 pour la première).
 * Déterministe sur le choix du palier (rotation par `count`), le « glitch » du palier 3 seul reste aléatoire.
 */
export function reply(command, count) {
  const cmd = String(command ?? '').trim()
  const specific = SPECIFIC.find(([re]) => re.test(cmd))?.[1]()
  const pool = count <= 3 ? TIER_A : count <= 8 ? TIER_B : TIER_C
  const line = pool[count % pool.length]
  const warning = count > 8 ? glitch(line) : line
  return specific ? `${specific}\n${warning}` : warning
}

export const PROMPT = 'root@vps:~# '
export const FAREWELL = 'Session ended. Thank you for your contribution to our logs. Please see yourself out.\n'
export const MAX_COMMANDS_MESSAGE = 'That is enough typing for one visit. The door is that way.\n'
