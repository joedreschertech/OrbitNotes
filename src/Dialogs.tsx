import * as Dialog from '@radix-ui/react-dialog';
import * as AlertDialog from '@radix-ui/react-alert-dialog';
import {X} from 'lucide-react';
import type {ReactNode} from 'react';
export function Modal({title,description,open,onClose,children}:{title:string;description?:string;open:boolean;onClose:()=>void;children:ReactNode}) {
 return <Dialog.Root open={open} onOpenChange={o=>!o&&onClose()}><Dialog.Portal><Dialog.Overlay className="modal-overlay"/><Dialog.Content className="modal-content" aria-describedby={description ? undefined : undefined}><div className="modal-heading"><Dialog.Title>{title}</Dialog.Title><Dialog.Close className="icon-button" aria-label="Close dialog"><X size={18}/></Dialog.Close></div><Dialog.Description className={description ? 'modal-description' : 'sr-only'}>{description || title}</Dialog.Description>{children}</Dialog.Content></Dialog.Portal></Dialog.Root>;
}
export function Confirm({title,description,open,onClose,onConfirm}:{title:string;description:string;open:boolean;onClose:()=>void;onConfirm:()=>void}) {
 return <AlertDialog.Root open={open} onOpenChange={o=>!o&&onClose()}><AlertDialog.Portal><AlertDialog.Overlay className="modal-overlay"/><AlertDialog.Content className="modal-content"><AlertDialog.Title>{title}</AlertDialog.Title><AlertDialog.Description className="modal-description">{description}</AlertDialog.Description><div className="modal-actions"><AlertDialog.Cancel className="secondary-button">Cancel</AlertDialog.Cancel><AlertDialog.Action className="danger-button" onClick={onConfirm}>Delete</AlertDialog.Action></div></AlertDialog.Content></AlertDialog.Portal></AlertDialog.Root>;
}
