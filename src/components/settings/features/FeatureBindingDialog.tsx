import { ArrowUpRight } from "lucide-react";
import { useRef, useState } from "react";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { AppSelect } from "@/components/ui/app-select";
import { clearFeatureBinding, updateDiaryChatFollowMain, updateFeatureBinding } from "@/domain/registry/registry-client";
import { FEATURE_NAMES, featureScope, featureStatus, protocolName, sameSelection, type FeatureSelection, type FeatureUsage } from "@/domain/registry/feature-bindings";
import { RegistryError, validLiteral } from "@/domain/registry/registry-types";
import { ConnectionError } from "../connections/ConnectionShared";
import { useRegistryTask } from "../connections/useRegistryTask";
import { FeatureSelectionSummary } from "./FeatureBindingSummary";
import { readFeatureSnapshot, type FeatureSnapshot } from "./feature-snapshot";

interface Outcome { snapshot: FeatureSnapshot; error: RegistryError | null }
export function FeatureBindingDialog({ initial, usage, onObserved, onSaved, onClose, onManageConnections, finalFocus }: {
  initial: FeatureSnapshot; usage: FeatureUsage; onObserved: (value: FeatureSnapshot) => void;
  onSaved: (cleared: boolean) => void; onClose: () => void; onManageConnections: () => void; finalFocus: () => HTMLElement | null;
}) {
  const [snapshot, setSnapshot] = useState(initial);
  const feature = snapshot.features.find(item => item.usage === usage)!;
  const followMain = feature.follow_main;
  const [draft, setDraft] = useState<FeatureSelection>(() => feature.selection ?? { connection_id: "", protocol: "", model: "" });
  const [confirmModel, setConfirmModel] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [review, setReview] = useState(false), [checked, setChecked] = useState(false);
  const [notice, setNotice] = useState("");
  const task = useRegistryTask<Outcome>();
  const lock = useRef(false);
  const connection = snapshot.registry.connections.find(item => item.id === draft.connection_id);
  const busy = task.state.status === "loading";
  const valid = !!connection?.enabled && connection.credential.configured && feature.allowed_protocols.includes(draft.protocol) && validLiteral(draft.model);
  const observe = (value: FeatureSnapshot) => { setSnapshot(value); onObserved(value); };
  const writeAndRead = (operation: (signal: AbortSignal) => Promise<unknown>) => task.run(async signal => {
    let error: RegistryError | null = null;
    try { await operation(signal); }
    catch (value) { error = value instanceof RegistryError ? value : new RegistryError("unknown"); }
    if (signal.aborted) throw new RegistryError("unknown");
    return { snapshot: await readFeatureSnapshot(signal), error };
  });
  const write = async (clear: boolean) => {
    if (lock.current || review || followMain || (!clear && !valid)) return;
    lock.current = true; setReview(true); setChecked(false); setNotice("");
    const intended = clear ? null : { ...draft, model: draft.model.trim() };
    try {
      const result = await writeAndRead(signal => clear
        ? clearFeatureBinding(usage, { signal })
        : updateFeatureBinding(usage, intended!, { signal }));
      if (!result) return;
      observe(result.snapshot); setChecked(true);
      const current = result.snapshot.features.find(item => item.usage === usage)!;
      if (!result.error && sameSelection(current.selection, intended)) { onSaved(clear); return; }
      setNotice(result.error ? `${result.error.message} 已重新读取当前状态，请核对后继续。` : "读回状态与本次提交不同，可能存在并发修改。请核对后继续。");
    } finally { lock.current = false; }
  };
  const changeFollowMain = async (enabled: boolean) => {
    if (lock.current || review || confirmClear || followMain === undefined || enabled === followMain) return;
    lock.current = true; setReview(true); setChecked(false); setNotice("");
    try {
      const result = await writeAndRead(signal => updateDiaryChatFollowMain(enabled, { signal }));
      if (!result) return;
      observe(result.snapshot); setChecked(true);
      const current = result.snapshot.features.find(item => item.usage === usage);
      if (!result.error && current?.follow_main === enabled) {
        setReview(false);
        setNotice(enabled ? "已开启跟随主聊天。" : "已关闭跟随主聊天。");
      } else {
        setNotice(result.error ? `${result.error.message} 已重新读取当前状态，请核对后继续。` : "读回状态与本次提交不同，请核对后继续。");
      }
    } finally { lock.current = false; }
  };
  const reread = async () => {
    if (lock.current) return;
    lock.current = true;
    try {
      const result = await task.run(async signal => ({ snapshot: await readFeatureSnapshot(signal), error: null }));
      if (result) { observe(result.snapshot); setChecked(true); setNotice("已读取当前状态。草稿仍保留，请核对后继续编辑。"); }
    } finally { lock.current = false; }
  };
  const connections = snapshot.registry.connections.map(item => ({ value: item.id,
    label: `${item.name} · ${item.enabled ? "已启用" : "已停用"}${item.credential.configured ? "" : " · 缺少 Key"}` }));
  if (draft.connection_id && !connection) connections.unshift({ value: draft.connection_id, label: `连接不存在：${draft.connection_id}` });
  const protocols = feature.allowed_protocols.map(value => ({ value, label: protocolName(value), disabled: false }));
  if (draft.protocol && !feature.allowed_protocols.includes(draft.protocol)) protocols.unshift({ value: draft.protocol, label: `${protocolName(draft.protocol)}（历史值，当前不允许）`, disabled: true });
  const modelInvalid = draft.model.length > 0 && !validLiteral(draft.model);
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent finalFocus={finalFocus} closeButtonProps={{ "aria-label": `关闭编辑${FEATURE_NAMES[usage]}` }}>
      <DialogHeader><DialogTitle>编辑{FEATURE_NAMES[usage]}</DialogTitle>
        <DialogDescription>{featureScope(feature)}</DialogDescription></DialogHeader>
      <DialogBody className="space-y-4">
        {followMain !== undefined && <div className={!followMain ? "flex items-center justify-between gap-4 border-b border-border/60 pb-4" : "flex items-center justify-between gap-4"}>
          <div className="space-y-1">
            <p className="text-xs font-medium text-foreground">跟随主聊天当前模型</p>
            <p className="text-xs leading-5 text-muted-foreground">新建日记投喂时，自动使用主聊天当前的 Connection、Protocol 和 Model。开关切换后即时生效。</p>
          </div>
          <Switch aria-label="跟随主聊天当前模型" checked={followMain} busy={busy}
            disabled={review || confirmClear} onCheckedChange={enabled => { void changeFollowMain(enabled); }} />
        </div>}
        {!followMain && <>
          {feature.diagnostic && <div role="alert" aria-label="绑定诊断" className="space-y-1 rounded-xl bg-warning/10 p-3 text-xs leading-5 text-warning-foreground">
            <p>{featureStatus(feature)}。请核对连接、协议和模型名称后修复分配。</p>
            <p className="[overflow-wrap:anywhere]">{usage} · 诊断：{feature.diagnostic}</p>
            {feature.selection && !snapshot.registry.connections.some(item => item.id === feature.selection!.connection_id) && <p className="[overflow-wrap:anywhere]">连接不存在：{feature.selection.connection_id}</p>}
          </div>}
          <div className="grid gap-2"><div className="flex items-center justify-between gap-2"><span className="text-xs font-medium text-muted-strong">连接</span>
            <Button variant="ghost" size="compact" className="-mx-2 h-7 min-h-7 px-2 text-xs text-primary-ink hover:bg-primary/10 hover:text-primary-ink" onClick={onManageConnections} disabled={busy}>管理连接<ArrowUpRight aria-hidden="true" className="size-3.5" /></Button></div>
            <AppSelect ariaLabel="连接" surface="translucent" controlSize="comfortable" className="text-sm text-foreground" placeholder="选择连接" value={draft.connection_id} options={connections}
              positionMethod="fixed" alignItemWithTrigger={false} contentClassName="max-h-[min(20rem,var(--available-height))] text-sm"
              disabled={busy || review} onValueChange={id => {
                if (id === draft.connection_id) return;
                const model = snapshot.registry.connections.find(item => item.id === id)?.default_model ?? null;
                setConfirmModel(!model);
                setDraft(previous => ({ ...previous, connection_id: id, model: model || previous.model }));
              }} />
          </div>
          <div className="grid gap-2"><span className="text-xs font-medium text-muted-strong">协议</span>
            <AppSelect ariaLabel="协议" surface="translucent" controlSize="comfortable" className="text-sm text-foreground" contentClassName="text-sm" placeholder="选择协议" value={draft.protocol} options={protocols}
              positionMethod="fixed" alignItemWithTrigger={false}
              disabled={busy || review} onValueChange={protocol => setDraft(previous => ({ ...previous, protocol }))} />
            {draft.protocol && !feature.allowed_protocols.includes(draft.protocol) && <p className="rounded-xl bg-warning/10 px-3 py-2 text-xs text-warning-foreground">历史协议已不符合当前功能约束，请主动选择允许的协议。</p>}
          </div>
          <div className="grid gap-2">
            <label className="grid gap-2 text-xs font-medium text-muted-strong"><span>模型名称</span>
              <Input aria-label="模型名称" aria-invalid={modelInvalid || undefined} surface="translucent" controlSize="comfortable" value={draft.model} disabled={busy || review}
                onChange={event => setDraft(previous => ({ ...previous, model: event.target.value }))} />
            </label>
            {modelInvalid && <p role="alert" className="text-xs text-destructive-foreground">模型名称需为 1–256 个字符，内部不能含空白或不可打印字符。</p>}
            <p className="text-xs leading-5 text-muted-foreground">可手动填写目录外模型；1–256 个字符，内部不能含空白或不可打印字符。不根据模型名推断协议。</p>
            {confirmModel && <p role="status" className="text-xs leading-5 text-muted-strong">此连接未设置默认模型，已保留当前模型名称，请确认是否适用。</p>}
          </div>
        </>}
        <ConnectionError error={task.state.error} />
        {notice && <p role="status" className="text-xs leading-5 text-muted-strong">{notice}</p>}
        {review && <div className="space-y-2 rounded-xl bg-warning/10 p-3 text-xs leading-5 text-warning-foreground" aria-label="写入结果核对">
          <p>写入后须核对当前后端状态，不会自动重发。草稿不会替换读回结果。</p>
          {checked && !busy && <div aria-label="读回的已保存分配" className="min-w-0 space-y-1 text-foreground">
            <p className="font-medium">读回的已保存分配</p>
            {followMain ? <p>当前跟随主聊天模型。</p> : feature.selection ? <FeatureSelectionSummary selection={feature.selection} connectionName={snapshot.registry.connections.find(item => item.id === feature.selection!.connection_id)?.name ?? feature.selection.connection_id} /> : <p>未返回已保存的分配。</p>}
          </div>}
          {!busy && <div className="flex flex-wrap gap-2"><Button variant="outline" size="compact" onClick={() => { void reread(); }}>重新读取当前状态</Button>
            <Button variant="outline" size="compact" disabled={!checked} onClick={() => { setReview(false); setConfirmClear(false); setNotice(""); task.reset(); }}>已核对，继续编辑</Button></div>}
        </div>}
        {!followMain && <>
          {snapshot.registry.migration_required && <p className="text-xs text-muted-foreground">明确保存或清除时，后端可能同时持久化 Registry v2。</p>}
          {!confirmClear ? <div className="border-t border-border/60 pt-2"><Button variant="ghost" size="compact" className="-mx-2 px-2 text-xs text-destructive-foreground hover:bg-destructive/10 hover:text-destructive-foreground" disabled={busy || review || (!feature.selection && !feature.diagnostic)} onClick={() => setConfirmClear(true)}>清除当前分配</Button></div>
            : <div role="group" aria-label="清除分配确认" className="space-y-2.5 rounded-xl border border-destructive/20 bg-destructive/8 p-3 text-xs leading-5">
              <p className="text-destructive-foreground">清除后此功能可能无法执行，不会自动切换到其他 Connection，也不会恢复历史兼容绑定。这不代表停用整个功能。</p>
              <div className="flex flex-wrap justify-end gap-2"><Button variant="ghost" size="compact" disabled={busy || review} onClick={() => setConfirmClear(false)}>取消清除</Button>
                <Button variant="destructive" size="compact" loading={busy} disabled={busy || review} onClick={() => { void write(true); }}>确认清除</Button></div>
            </div>}
        </>}
      </DialogBody>
      <DialogFooter><Button variant="ghost" onClick={onClose}>取消</Button>
        {!followMain && <Button loading={busy} disabled={busy || review || confirmClear || !valid} onClick={() => { void write(false); }}>保存分配</Button>}</DialogFooter>
    </DialogContent>
  </Dialog>;
}
