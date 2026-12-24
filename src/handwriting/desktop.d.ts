import type {Notebook} from './types';
declare global{
  interface Window{
    joeWrites?:{
      load():Promise<Notebook|null>;
      save(notebook:Notebook):Promise<void>;
      exportFile(name:string,data:string,kind:'json'|'svg'|'png'):Promise<boolean>;
      print():Promise<void>;
      recognize(png:string):Promise<{text:string;lines:{text:string;x:number;y:number;width:number;height:number}[]}>;
      finishClose():Promise<void>;
      importPaper():Promise<{background:string;sourceName:string}[]|null>;
      onMenu(callback:(action:string)=>void):()=>void;
    };
  }
}
export {};
