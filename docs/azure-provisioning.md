# Azure Speech provisioning, pre-written

Status: blocked on the Azure subscription. The account mostafamohamed.7493@outlook.com
signed in fine, but its Subscriptions blade reads 0 of 0 and the Azure sign-up answers
"Your account is under review". Nothing below has been run.

## Region

West Europe. It is one of the regions Azure lists for Speech, it is the nearest large
Speech region to Egypt among the EU options, and Arabic neural voices are served from
every Speech region, so the 16 Arabic locales do not narrow the choice.

## What gets created

- Resource group: `vela-studio`, in westeurope
- Speech account: `vela-speech-we`, kind `SpeechServices`, SKU `F0` (free), custom
  subdomain `vela-speech-we`
- Nothing else. F0 is the only tier this account may create.

## The requests, in order

All three need a bearer token from `az account get-access-token --resource https://management.azure.com`,
or the portal's own session.

1. Resource group

```
PUT https://management.azure.com/subscriptions/{subscriptionId}/resourceGroups/vela-studio?api-version=2021-04-01
{ "location": "westeurope" }
```

2. Speech account (this is the request body worth checking twice)

```
PUT https://management.azure.com/subscriptions/{subscriptionId}/resourceGroups/vela-studio/providers/Microsoft.CognitiveServices/accounts/vela-speech-we?api-version=2022-10-01
{
  "location": "westeurope",
  "sku": { "name": "F0" },
  "kind": "SpeechServices",
  "properties": {
    "customSubDomainName": "vela-speech-we",
    "publicNetworkAccess": "Enabled",
    "disableLocalAuth": false
  }
}
```

`kind` must be `SpeechServices`; the same resource type covers OpenAI and Vision under
other kinds, so a wrong kind creates a resource with no Speech endpoint. F0 is one per
subscription per region.

3. Keys

```
POST https://management.azure.com/subscriptions/{subscriptionId}/resourceGroups/vela-studio/providers/Microsoft.CognitiveServices/accounts/vela-speech-we/listKeys?api-version=2022-10-01
```

Returns `key1` and `key2`. Take `key1`. The endpoint the Worker calls is
`https://westeurope.tts.speech.microsoft.com/cognitiveservices/v1`, which is already what
`worker/src/azure.js` builds from `AZURE_SPEECH_REGION`.

## Storing it

- Worker secrets: `AZURE_SPEECH_KEY` and `AZURE_SPEECH_REGION=westeurope`, written with
  `wrangler secret put` reading from a file, never typed into a command line or a message.
- Vault entry for the owner's record: kind login, name `Azure Speech (Vela)`, username
  `westeurope`, password written from the same file with `--password-path` so the value is
  never printed. Sites: none, because a key belongs to no website.
- Flip the flag: `INSERT INTO settings(key,value) VALUES('azure_enabled','1') ON CONFLICT(key) DO UPDATE SET value=excluded.value`.

## Then the switch

1. `GET /api/admin/azure` should read `ready: true`.
2. `POST /api/admin/azure/seed` creates the 32 Arabic voices.
3. `POST /api/admin/previews` fills their samples, one short line per locale.
4. Confirm every one of the 16 locales with a real synthesis request.

## Monthly free allowance that applies to pay-as-you-go

From the Azure Speech pricing page, Free (F0) tier: Text to Speech neural is
**0.5 million characters free per month**, and speech to text is 5 audio hours per month.
Those are monthly allowances on the F0 resource, separate from any subscription credit.
The library previews (about 5,500 characters) and ordinary use sit well inside that.
