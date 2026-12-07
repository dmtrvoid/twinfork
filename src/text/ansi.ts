// A command's colour codes (the SGR and cursor sequences a tool writes to a terminal) are no words: what a person reads of
// a failed step — the journal, the one line of its cause — is the text without them (shadcn's
// «ESC[36m.ESC[39m ESC[96mdev:registryESC[39m: Failed»). Node's own stripper does it; this name is what the code reads.
export { stripVTControlCharacters as stripAnsi } from "node:util";
