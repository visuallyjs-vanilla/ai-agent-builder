import '@visuallyjs/browser-ui/css/visuallyjs.css';
import './ai-agent-builder.css';
import {
    createSurface,
    MiniviewPlugin,
    BackgroundPlugin,
    GeneratedGridBackground,
    LabelOverlay,
    isNode,
    isPort,
    getDownstreamVertices,
    DatasetIndex
} from '@visuallyjs/browser-ui';
import modelOptions from './model-options';
import renderOptions from './render-options';
import Providers from './providers';
import {
    addChild,
    replacePlaceholder,
    addChildAction,
    replacePlaceholderWithAction,
    setTrigger,
    addAgentSkill,
    addCondition,
    deleteCondition,
    deleteVertex,
    lookupIcon,
    isCondition,
    iconBase
} from './model-operations';
import {VanillaInspector} from '@visuallyjs/browser-ui';

const escapeHTML = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
}[c]!));
const root = document.querySelector<HTMLElement>('#app')!;
root.className = 'vjs-ai-agent-root';
root.innerHTML = '<div id="canvas" style="position:absolute;inset:0"></div><div id="buttons" class="vjs-button-bar"></div><div id="miniview" style="position:absolute;left:15px;bottom:15px"></div><div id="inspector"></div>';
const actions: any[] = await (await fetch('/actions.json')).json();
const triggers: any[] = await (await fetch('/triggers.json')).json();
const remove = '<button class="vjs-ai-delete-button" data-action="delete-node" data-vjs-no-events="true" title="Delete"><img src="/icons/trash.svg" alt="Delete"/></button>';
const optionsMenu = '<div class="vjs-ai-node-options" tabindex="0"><button class="vjs-ai-node-options-button" title="Options"><img src="/icons/more-horizontal.svg" width="16" height="16" alt="Options"/></button><div class="vjs-ai-node-options-menu"><button data-action="delete-node" class="vjs-ai-node-options-menu-item">Delete Node</button><button data-action="change-action" class="vjs-ai-node-options-menu-item">Change action</button></div></div>';
const leaf = '<div class="vjs-ai-node-leaf-action"><div class="vjs-ai-node-line"></div><button class="vjs-ai-node-add-button vjs-next-step-picker" data-action="next-step"><img src="/icons/plus.svg" alt="Add" style="width:100%;height:100%"/></button></div>';
const header = (options = optionsMenu) => '<div class="vjs-ai-node-header"><img class="vjs-ai-node-icon" src="/default-icon.svg" alt="{{provider}}"/><div class="vjs-ai-node-name" title="{{name}}">{{name}}</div>' + options + '</div>';
const ports = '<r-each in="conditions" key="id"><div data-vjs-port="{{id}}" data-vjs-source="true"></div></r-each>';
const view = {
    nodes: {
        default: {
            template: '<div class="vjs-ai-node">' + header() + '<div class="vjs-ai-node-body"><div class="vjs-ai-node-summary">{{summary}}</div></div>' + leaf + '</div>',
            events: {
                tap: p => {
                    if (!(p.e.target as Element).closest('button,[data-action]'))
                        p.model.setSelection(p.obj);
                }
            }
        },
        trigger: {template: '<div class="vjs-ai-node vjs-ai-trigger-node"><r-if test="provider">' + header() + '<div class="vjs-ai-node-body"><div class="vjs-ai-node-summary">{{summary}}</div></div></r-if><r-if test="!provider"><div style="padding:15px;margin:0 auto;text-align:center;cursor:pointer" data-action="select-trigger">Select Trigger</div></r-if>' + leaf + '<img src="/icons/trigger-top.svg" class="vjs-ai-trigger-top" alt=""/></div>'},
        decision: {template: '<div class="decision-node vjs-ai-node">' + header(remove) + ports + '</div>'},
        agent: {template: '<div class="vjs-ai-node"><div class="vjs-ai-node-header"><div class="vjs-ai-node-name">{{name}}</div><button class="vjs-ai-button vjs-ai-agent-add-skill-button" data-action="add-skill">+ Skill</button>' + remove + '</div><div class="vjs-ai-node-body"><div class="agent-skills-list"><r-each in="skills" key="id"><div class="agent-skill-item"><img class="agent-skill-icon" data-provider="{{provider}}"/><span class="agent-skill-name">{{name}}</span><button class="agent-skill-delete" data-action="remove-skill" data-skill-id="{{id}}" title="Remove skill"></button></div></r-each></div></div>' + ports + '</div>'},
        placeholder: {template: '<div class="vjs-ai-node placeholder-node"><button class="vjs-ai-node-add-button vjs-next-step-picker" data-action="next-step" data-vjs-popup-anchor="center"><img src="/icons/plus.svg" alt="Add" style="width:100%;height:100%"/></button></div>'}
    }, edges: {
        default: {
            overlays: [{
                type: LabelOverlay.type, options: {
                    useHTMLElement: true, cssClass: 'condition-label', label: p => {
                        const e = p.connection?.edge || p.edge || p.obj || p;
                        return e.source && isCondition(e.source) ? e.source.data.label || '' : '';
                    }, events: {
                        click: p => {
                            if (isCondition(p.edge.source))
                                surface.model.setSelection(p.edge.source);
                        }
                    }
                }
            }]
        }, placeholder: {cssClass: 'vjs-ai-placeholder-edge'}
    }
};
for (const type of ['trigger', 'decision', 'agent'])
    view.nodes[type].events = view.nodes.default.events;
const surface = createSurface(document.querySelector<HTMLElement>('#canvas')!, {
    ...renderOptions,
    view,
    plugins: [{
        type: MiniviewPlugin.type,
        options: {container: document.querySelector('#miniview')}
    }, {type: BackgroundPlugin.type, options: {type: GeneratedGridBackground.type}}]
} as any, modelOptions);
const model = surface.model;

function paintNode(node: any) {
    const el = surface.getRenderedElement(node) as HTMLElement;
    if (!el)
        return;
    el.querySelectorAll<HTMLImageElement>('.vjs-ai-node-icon').forEach(img => img.src = lookupIcon(node.data));
    el.querySelectorAll<HTMLImageElement>('.agent-skill-icon').forEach(img => img.src = iconBase + '/' + (Providers.find(p => p.id === img.dataset.provider)?.icon || ''));
    el.querySelectorAll<HTMLElement>('.vjs-ai-node-leaf-action').forEach(leaf => leaf.style.display = node.getAllSourceEdges().length ? 'none' : '');
}

surface.bind('node:render', p => paintNode(p.vertex || p.node));
for (const event of ['edge:added', 'edge:removed', 'node:updated', 'dataLoadEnd'])
    model.bind(event, () => queueMicrotask(() => model.getNodes().forEach(paintNode)));
let popup: HTMLElement | null = null;

function closePopup() {
    popup?.remove();
    popup = null;
}

function nextStep(vertex: any, button: HTMLElement) {
    closePopup();
    popup = document.createElement('div');
    popup.className = 'vjs-next-step';
    popup.style.cssText = 'position:fixed;z-index:1500;background:white;border:1px solid #ddd;box-shadow:0 4px 16px #0002;border-radius:6px';
    const rect = button.getBoundingClientRect();
    popup.style.left = Math.min(rect.left, innerWidth - 220) + 'px';
    popup.style.top = Math.min(rect.bottom + 8, innerHeight - 180) + 'px';
    for (const [label, type, icon] of [['Perform an action', 'action', 'action'], ['Decision', 'decision', 'condition'], ['Enter AI agent', 'agent', 'ai']]) {
        const row = document.createElement('div');
        const img = document.createElement('img');
        img.src = '/icons/' + icon + '.svg';
        img.width = 16;
        img.height = 16;
        img.style.marginRight = '10px';
        row.append(img, document.createTextNode(label));
        row.onclick = e => {
            e.stopPropagation();
            closePopup();
            if (type === 'action') {
                browse({
                    action: 'add-action',
                    obj: vertex
                }, item => vertex.type === 'placeholder' ? replacePlaceholderWithAction(item, {
                    obj: vertex,
                    model
                }) : addChildAction(item, {obj: vertex, model}));
            } else {
                const payload = {name: type === 'decision' ? 'Decision' : 'Agent', ...(type === 'agent' ? {skills: []} : {})};
                if (vertex.type === 'placeholder')
                    replacePlaceholder(vertex, type, payload, model);
                else
                    addChild(vertex, type, payload, model);
            }
        };
        popup.append(row);
    }
    document.body.append(popup);
}

function modal(title: string) {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    const content = document.createElement('div');
    content.className = 'modal-content';
    content.setAttribute('role', 'dialog');
    content.setAttribute('aria-label', title);
    content.onclick = e => e.stopPropagation();
    overlay.append(content);
    const close = () => overlay.remove();
    overlay.onclick = close;
    document.body.append(overlay);
    return {overlay, content, close};
}

function confirmAction(title: string, message: string, proceed: () => void) {
    const {content, close} = modal(title);
    content.classList.add('confirm-modal');
    const heading = document.createElement('h3');
    heading.textContent = title;
    const p = document.createElement('p');
    p.textContent = message;
    const footer = document.createElement('div');
    footer.className = 'confirm-modal-footer';
    for (const [label, fn] of [['Cancel', close], ['Confirm', () => {
        proceed();
        close();
    }]] as const) {
        const b = document.createElement('button');
        b.className = 'vjs-ai-button';
        b.textContent = label;
        b.onclick = fn;
        footer.append(b);
    }
    content.append(heading, p, footer);
}

function browse(context: any, onSelect: (item: any) => void) {
    const {content, close} = modal(context.title || 'Select an Action');
    content.innerHTML = '<div class="action-browser"><div class="action-browser-header"><div class="action-browser-header-title"><h3></h3><input type="text" placeholder="search" class="action-browser-search"/></div><button class="close-button" title="Close">×</button></div><div class="action-browser-content"></div></div>';
    const trigger = context.action === 'set-trigger', key = trigger ? 'triggers' : 'actions',
        catalog = trigger ? triggers : actions;
    content.querySelector('h3')!.textContent = context.title || (trigger ? 'Select a Trigger' : 'Select an Action');
    (content.querySelector('.close-button') as HTMLElement).onclick = close;
    const index = new DatasetIndex({fields: ['name', 'desc', 'provider']});
    for (const provider of catalog)
        index.addAll(...provider[key].map(item => ({...item, provider: provider.provider})));
    const search = content.querySelector<HTMLInputElement>('input')!,
        list = content.querySelector<HTMLElement>('.action-browser-content')!,
        excluded = new Set((context.excludedActions || []).map(a => a.id));

    function draw() {
        const hits = search.value ? new Set(index.search(search.value).map(h => h.document.id)) : null;
        list.replaceChildren();
        for (const provider of catalog) {
            const items = provider[key].filter(item => !hits || hits.has(item.id));
            if (!items.length)
                continue;
            const section = document.createElement('div');
            section.className = 'provider-section';
            const title = document.createElement('h2');
            title.className = 'provider-name';
            title.textContent = provider.provider;
            section.append(title);
            const grid = document.createElement('div');
            grid.className = 'actions-grid';
            const icon = provider.icon || Providers.find(p => p.id === provider.provider)?.icon;
            for (const item of items) {
                const card = document.createElement('div');
                card.className = 'action-card';
                if (excluded.has(item.id)) {
                    card.classList.add('action-card-disabled');
                    card.style.cssText = 'opacity:.5;pointer-events:none;filter:grayscale(1)';
                }
                card.innerHTML = '<div class="action-card-left"><img class="action-card-icon" src="' + escapeHTML(iconBase + '/' + icon) + '"/></div><div class="action-card-content"><div class="action-card-name">' + escapeHTML(item.name) + '</div><div class="action-card-desc">' + escapeHTML(item.desc) + '</div></div>';
                card.onclick = () => {
                    if (!excluded.has(item.id)) {
                        close();
                        onSelect({...item, provider: provider.provider, providerIcon: icon});
                    }
                };
                grid.append(card);
            }
            section.append(grid);
            list.append(section);
        }
    }

    search.addEventListener('input', draw);
    draw();
    search.focus();
}

const field = (id: string, name: string, datatype = 'string', desc = '') => '<div class="vjs-inspector-field"><label>' + escapeHTML(name) + '</label>' + (datatype === 'string' || datatype === 'array' ? '<textarea rows="3" vjs-att="' + id + '" placeholder="' + escapeHTML(desc + (datatype === 'array' ? ' (comma separated)' : '')) + '"></textarea>' : datatype === 'boolean' ? '<select vjs-att="' + id + '"><option value=""></option><option value="true">True</option><option value="false">False</option></select>' : '<input type="' + (datatype === 'number' ? 'number' : 'text') + '" vjs-att="' + id + '" placeholder="' + escapeHTML(desc) + '"/>') + '<div class="vjs-field-desc">' + escapeHTML(desc) + '</div></div>';
const inspector = new VanillaInspector({
    ui: surface,
    container: document.querySelector<HTMLElement>('#inspector')!,
    cacheTemplates: false,
    emptyTemplate: '<div></div>',
    templateResolver: obj => {
        const node: any = obj;
        let body = '', title = '';
        if (isPort(obj)) {
            title = 'Prompt';
            body = '<label>Name<input type="text" vjs-att="label" vjs-focus/></label>';
        } else if (obj.type === 'agent' || obj.type === 'decision') {
            title = obj.type === 'agent' ? 'Agent' : 'Decision';
            body = field('name', 'Name') + field(obj.type === 'agent' ? 'prompt' : 'summary', obj.type === 'agent' ? 'Prompt' : 'Summary') + '<div class="vjs-inspector-field-row"><h4>Conditions</h4><button class="vjs-ai-button" data-inspector="add-condition">Add Condition</button></div>' + (node.data.conditions || []).map(c => '<div class="vjs-inspector-field vjs-inspector-field-row"><input type="text" vjs-att="label" vjs-port="' + escapeHTML(c.id) + '"/><button class="vjs-ai-delete-button" data-inspector="delete-condition" data-condition-id="' + escapeHTML(c.id) + '" title="Delete condition">×</button></div>').join('');
        } else {
            const provider = actions.find(p => p.provider.toLowerCase() === String(node.data.provider || '').toLowerCase());
            const action = provider?.actions.find(a => a.id === node.type);
            title = action?.name || 'Action not found!';
            body = field('name', 'Name') + field('summary', 'Summary') + (action?.properties || []).map(p => field(p.id, p.name, p.datatype, p.desc)).join('');
        }
        return '<div class="modal-overlay" data-inspector="backdrop"><div class="modal-content inspector-modal"><div class="vjs-ai-inspector"><div class="vjs-inspector-header"><div class="vjs-inspector-title"><h3>' + escapeHTML(title) + '</h3></div><button class="close-button" data-inspector="close">×</button></div><div class="vjs-inspector-properties">' + body + '</div><div class="vjs-inspector-footer"><button class="vjs-ai-button" data-inspector="close">Done</button></div></div></div></div>';
    }
});
const inspectorContainer = document.querySelector<HTMLElement>('#inspector')!;
inspectorContainer.addEventListener('click', e => {
    e.stopPropagation();
    const target = e.target as HTMLElement, action = target.closest<HTMLElement>('[data-inspector]');
    if (!action)
        return;
    const cmd = action.dataset.inspector;
    if (cmd === 'close' || (cmd === 'backdrop' && target === action)) {
        model.clearSelection();
        return;
    }
    const obj = inspector.current[0] as any;
    if (!obj)
        return;
    if (cmd === 'add-condition') {
        addCondition(obj, model);
        model.setSelection(obj);
        inspector.$refresh();
    } else if (cmd === 'delete-condition') {
        const id = action.dataset.conditionId!, port = obj.getPort(id);
        const proceed = () => {
            deleteCondition(obj, id, model);
            model.setSelection(obj);
            inspector.$refresh();
        };
        if (getDownstreamVertices(port, false).length)
            confirmAction('Delete Condition?', 'This condition has downstream vertices which will also be deleted. Are you sure?', proceed);
        else
            proceed();
    }
});
document.querySelector('#canvas')!.addEventListener('click', e => {
    const button = (e.target as Element).closest<HTMLElement>('[data-action]');
    if (!button)
        return;
    e.stopPropagation();
    const obj = surface.getModelObjectFromElement(button, true, false)?.obj as any;
    if (!obj)
        return;
    const cmd = button.dataset.action;
    if (cmd === 'next-step')
        nextStep(obj, button);
    else if (cmd === 'select-trigger')
        browse({action: 'set-trigger'}, item => setTrigger(obj, model, item));
    else if (cmd === 'add-skill')
        browse({
            action: 'add-skill',
            title: 'Select Skill',
            excludedActions: obj.data.skills || []
        }, item => addAgentSkill(obj, model, item));
    else if (cmd === 'change-action') {
        const trigger = obj.type === 'trigger';
        browse({
            action: trigger ? 'set-trigger' : 'change-action',
            excludedActions: [{id: trigger ? obj.data.trigger : obj.type}]
        }, item => trigger ? setTrigger(obj, model, item) : model.updateNode(obj, {
            provider: item.provider,
            name: item.name,
            summary: item.desc,
            type: item.id
        }));
    } else if (cmd === 'delete-node') {
        const proceed = () => deleteVertex(obj, model);
        if (getDownstreamVertices(obj, false).length)
            confirmAction('Delete Node?', 'This node has downstream vertices which will also be deleted. Are you sure?', proceed);
        else
            proceed();
    } else if (cmd === 'remove-skill') {
        const skill = obj.data.skills.find(s => s.id === button.dataset.skillId);
        confirmAction('Remove Skill?', 'Are you sure you want to remove the skill "' + skill.name + '"?', () => model.updateNode(obj, {skills: obj.data.skills.filter(s => s.id !== skill.id)}));
    }
});
const file = document.createElement('input');
file.type = 'file';
file.accept = '.json';
file.hidden = true;
document.body.append(file);
file.onchange = async () => {
    const selected = file.files?.[0];
    if (selected) {
        try {
            const data = JSON.parse(await selected.text());
            model.clear();
            model.load({data});
        } catch (error) {
            console.error('Failed to parse file', error);
        }
    }
    file.value = '';
};
for (const [title, icon, handler] of [['Zoom To Fit', 'zoom-to-fit', () => surface.zoomToFit()], ['Undo', 'undo', () => model.undo()], ['Redo', 'redo', () => model.redo()], ['Save', 'save', () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(model.exportData(), null, 2)], {type: 'application/json'}));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'workflow.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}], ['Load', 'load', () => file.click()], ['New', 'plus', () => {
    model.clear();
    model.addNode({type: 'trigger', name: 'New Trigger', summary: 'Configure this trigger'});
    surface.zoomToFit();
}]] as const) {
    const button = document.createElement('button');
    button.title = title;
    button.innerHTML = '<img src="/icons/' + icon + '.svg" width="16" height="16" alt=""/><span>' + title + '</span>';
    button.onclick = handler;
    document.querySelector('#buttons')!.append(button);
}
model.load({url: '/dataset.json'});
