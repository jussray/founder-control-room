const form = document.querySelector('#launch-form');
const button = document.querySelector('#generate');
const errorBox = document.querySelector('#error');
const empty = document.querySelector('#empty');
const progress = document.querySelector('#progress');
const progressTitle = document.querySelector('#progress-title');
const progressMessage = document.querySelector('#progress-message');
const result = document.querySelector('#result');
const trace = document.querySelector('#trace');
const traceText = document.querySelector('#trace-text');
let latestCampaign = null;

function setProgress(title, message) {
  progress.hidden = false;
  progressTitle.textContent = title;
  progressMessage.textContent = message;
}
function addTrace(text) {
  trace.hidden = false;
  traceText.textContent += text;
}
function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = String(text);
  return element;
}
function taskRow(badge, title, description, badgeClass = '') {
  const row = node('div', 'task');
  row.append(node('span', 'task-badge ' + badgeClass, badge));
  const content = node('div');
  content.append(node('strong', '', title));
  content.append(node('p', '', description));
  row.append(content);
  return row;
}
function renderCampaign(campaign) {
  latestCampaign = campaign;
  empty.hidden = true;
  result.hidden = false;
  document.querySelector('#campaign-name').textContent = campaign.campaignName;
  document.querySelector('#concept').textContent = campaign.concept;
  document.querySelector('#positioning').textContent = campaign.positioning;
  document.querySelector('#audience-insight').textContent = campaign.audienceInsight;
  const pillars = document.querySelector('#pillars');
  pillars.replaceChildren(...campaign.messagePillars.map((item) => node('span', 'pillar', item)));
  const variants = document.querySelector('#variants');
  variants.replaceChildren();
  campaign.variants.forEach((item, index) => {
    const card = node('article', 'variant');
    card.append(node('small', '', 'DIRECTION 0' + (index + 1) + ' · ' + item.channel));
    card.append(node('h5', '', item.headline));
    card.append(node('p', '', item.body));
    card.append(node('p', 'angle', item.angle));
    variants.append(card);
  });
  const checklist = document.querySelector('#launch-checklist');
  checklist.replaceChildren(...campaign.launchChecklist.map((item) => taskRow(item.priority, item.task, item.owner + ' · ' + item.timing, item.priority)));
  const risks = document.querySelector('#risks');
  risks.replaceChildren(...campaign.riskRegister.map((item) => taskRow(item.severity, item.risk, item.mitigation, item.severity)));
  const owners = document.querySelector('#owners');
  owners.replaceChildren(...campaign.ownerChecklist.map((item) => taskRow(item.owner, item.task, 'Done when: ' + item.doneWhen)));
  document.querySelector('#image-prompt').textContent = campaign.imagePrompt;
  document.querySelector('#questions').replaceChildren(...campaign.followUpQuestions.map((q) => node('li', '', q)));
  document.querySelector('#image-wrap').hidden = true;
}
function formPayload() {
  const data = new FormData(form);
  return {
    brief: data.get('brief'),
    audience: data.get('audience'),
    product: data.get('product'),
    brand: data.get('brand'),
    tone: data.get('tone'),
    launchDate: data.get('launchDate'),
    channels: Array.from(form.querySelectorAll('input[name="channels"]:checked')).map((input) => input.value),
    constraints: data.get('constraints'),
    assets: data.get('assets'),
    generateImage: data.get('generateImage') === 'on',
  };
}
function readEventStream(response, handlers) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  return (async () => {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      while (true) {
        const boundary = /\r?\n\r?\n/.exec(buffer);
        if (!boundary || boundary.index === undefined) break;
        const frame = buffer.slice(0, boundary.index);
        buffer = buffer.slice(boundary.index + boundary[0].length);
        const lines = frame.split(/\r?\n/);
        const event = lines.find((line) => line.startsWith('event:'))?.slice(6).trim();
        const payload = lines.filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trim()).join('\n');
        if (!event || !payload) continue;
        let parsed;
        try { parsed = JSON.parse(payload); } catch { continue; }
        handlers[event]?.(parsed);
      }
    }
  })();
}
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  errorBox.hidden = true;
  result.hidden = true;
  trace.hidden = true;
  traceText.textContent = '';
  empty.hidden = true;
  latestCampaign = null;
  button.disabled = true;
  button.querySelector('span').textContent = 'Building…';
  setProgress('Preparing your brief', 'Validating inputs before the campaign is generated.');
  try {
    const response = await fetch('/launch-desk/generate', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
      body: JSON.stringify(formPayload()),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.message || 'Launch Desk could not start. Check your sign-in and server configuration.');
    }
    const handlers = {
      progress: (data) => setProgress('Launch Desk is working', data.message),
      tool: (data) => {
        addTrace('✓ ' + data.name + ' · ' + data.status + '\n');
      },
      delta: (data) => {
        addTrace(data.text || '');
      },
      package: (data) => {
        renderCampaign(data.campaign);
        setProgress('Campaign package ready', 'Review the concept, copy, risks and owner assignments below.');
      },
      image: (data) => {
        const image = document.querySelector('#campaign-image');
        image.src = data.dataUrl;
        document.querySelector('#image-wrap').hidden = false;
      },
      image_error: (data) => addTrace('\nImage note: ' + data.message + '\n'),
      error: (data) => { throw new Error(data.message || 'Generation failed.'); },
      done: () => { progress.hidden = true; },
    };
    await readEventStream(response, handlers);
    if (!latestCampaign) throw new Error('The model did not return a complete campaign package.');
  } catch (error) {
    progress.hidden = true;
    errorBox.textContent = error instanceof Error ? error.message : 'Unexpected error. Please try again.';
    errorBox.hidden = false;
    if (!latestCampaign) empty.hidden = false;
  } finally {
    button.disabled = false;
    button.querySelector('span').textContent = 'Build campaign';
  }
});
document.querySelector('#copy-all').addEventListener('click', async () => {
  if (!latestCampaign) return;
  await navigator.clipboard.writeText(JSON.stringify(latestCampaign, null, 2));
  document.querySelector('#copy-all').textContent = 'Copied';
});
