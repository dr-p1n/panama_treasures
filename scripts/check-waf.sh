#!/usr/bin/env bash
# Is Cloudflare's edge WAF actually in front of each hostname? Read-only: it sends a normal request and then the same
# request carrying a Log4Shell-style header, and reports whether the edge answers the second with a 403 (a WAF block)
# while the first is not blocked. The payload points at 127.0.0.1 and nothing executes; it is the string managed rules look for.
#
#   bash scripts/check-waf.sh                      # the production hosts
#   bash scripts/check-waf.sh example.com a.b.c    # other hosts
#
# This proves "some managed rule is active at the edge for this host". It cannot show WHICH ruleset or plan is on, and it is not
# a rate limit test: those live in the Cloudflare dashboard (Security > WAF) and are read there.
set -u
hosts=("$@")
[ ${#hosts[@]} -eq 0 ] && hosts=(panamatreasures.com www.panamatreasures.com admin.panamatreasures.com media.panamatreasures.com panamatreasures-ecommerce.pages.dev)
payload='${jndi:ldap://127.0.0.1/a}'
fail=0
printf '%-44s %-9s %-9s %s\n' HOST NORMAL CANARY RESULT
for h in "${hosts[@]}"; do
  # -L: a host that only redirects (www -> apex) counts by where it ends up; the header is sent on the redirected request too.
  normal=$(curl -s -o /dev/null -m 15 -L -w '%{http_code}' "https://$h/" || echo ERR)
  canary=$(curl -s -o /dev/null -m 15 -L -w '%{http_code}' -H "X-Api-Version: $payload" "https://$h/" || echo ERR)
  if [ "$canary" = "403" ] && [ "$normal" != "403" ]; then r="WAF blocks the canary"
  elif [ "$canary" = "403" ]; then r="403 on both (cannot tell: Access or a block-all rule?)"; fail=1
  else r="NOT BLOCKED: no managed rule answered"; fail=1; fi
  printf '%-44s %-9s %-9s %s\n' "$h" "$normal" "$canary" "$r"
done
exit $fail
