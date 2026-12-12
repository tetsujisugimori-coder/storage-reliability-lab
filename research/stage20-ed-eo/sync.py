"""OneDrive-inspired model; NO service calls. Separate pending graph from canonical."""
from store import encode, sha, dossier, Rejected, parse
def assemble(parent, content):
    payload=dossier(content)
    return {"parent":parent,"value":sha(encode(payload))}
class Collector:
    def __init__(self,trusted):
        self.trusted=trusted
        self.candidates={}
    def observe(self, identifier, manifest=None, payload=None, deleted=False):
        if deleted: return "DELETION_OBSERVED_CANONICAL_UNCHANGED"
        if not isinstance(identifier,str): raise Rejected("identifier")
        if (manifest is not None and (not isinstance(manifest,dict) or set(manifest)!={"parent","value"})):
            return "INVALID_MANIFEST"
        slot=self.candidates.setdefault(identifier,{})
        supplied={k:parse(encode(v)) for k,v in {"manifest":manifest,"payload":payload}.items() if v is not None}
        if any(k in slot and encode(slot[k])!=encode(v) for k,v in supplied.items()):
            self.candidates[identifier+"-conflict-"+sha(encode(supplied))]=supplied
            return "CONFLICT_ISOLATED"
        slot.update(supplied)
        if set(slot)!={"manifest","payload"}: return "PENDING_INCOMPLETE"
        try: fingerprint=sha(encode(dossier(slot["payload"])))
        except Rejected: return "PENDING_OR_INVALID"
        m=slot["manifest"]
        if m["value"]!=fingerprint: return "HASH_MISMATCH"
        if fingerprint==self.trusted: return "ALREADY_KNOWN"
        if m["parent"]!=self.trusted: return "PARENT_DIFFERS_RESCUE"
        return "REVIEW_CANDIDATE_ONLY"
