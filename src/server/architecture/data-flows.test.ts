import { describe, expect, it } from "vitest";

import { extractDataFlows, linkDataFlows } from "./data-flows";

const flows = (source: string) => extractDataFlows("a.py", source);

describe("extractDataFlows", () => {
  it("reads literal paths from common libraries", () => {
    expect(flows(`df = pd.read_csv('data/a.csv')\nm = joblib.load("models/m.pkl")\nnp.load('x.npy')`).reads).toEqual(["data/a.csv", "models/m.pkl", "x.npy"]);
    expect(flows(`df.to_csv('out/a.csv', index=False)\njoblib.dump(model, '../models/m.pkl')`).writes).toEqual(["models/m.pkl", "out/a.csv"]);
  });

  it("follows simple variables and os.path.join", () => {
    const source = `output = os.path.join(project_dir, 'data', 'clean.csv')\ndf.to_csv(output, index=False)\nbest = '../models/best.pkl'\njoblib.dump(m, best)`;
    expect(flows(source).writes).toEqual(["data/clean.csv", "models/best.pkl"]);
  });

  it("uses open's mode to tell reading from writing", () => {
    const source = `F = "store/a.json"\nwith open(F, 'r') as f: pass\nwith open("b.json", "w") as g: pass\nwith open("c.json", mode="a") as h: pass\nwith open("d.json") as i: pass`;
    expect(flows(source)).toEqual({ reads: ["d.json", "store/a.json"], writes: ["b.json", "c.json"] });
  });

  it("refuses names built while the program runs", () => {
    const source = `joblib.dump(m, f'../models/{name}.pkl')\nm = os.path.join(base, name)\njoblib.dump(m, m)\ndf.to_csv(path)\nx = df.to_csv(index=False)\npd.read_csv("https://a.com/x.csv")`;
    expect(flows(source)).toEqual({ reads: [], writes: [] });
  });

  it("refuses a variable pointed at two different files", () => {
    expect(flows(`p = "a.csv"\np = "b.csv"\npd.read_csv(p)`).reads).toEqual([]);
  });

  it("ignores comments, non-data files and other languages", () => {
    expect(flows(`# pd.read_csv('a.csv')\nopen('notes.md')\nopen('main.py')`).reads).toEqual([]);
    expect(extractDataFlows("a.js", "pd.read_csv('a.csv')").reads).toEqual([]);
  });

  it("doesn't mistake Image.open for a file the code owns", () => {
    expect(flows(`Image.open('photo.json')`).reads).toEqual([]);
  });
});

describe("linkDataFlows", () => {
  it("links a writer to each reader, and matches paths across folders", () => {
    const links = linkDataFlows(
      new Map([
        ["src/train.py", extractDataFlows("src/train.py", "joblib.dump(m, '../models/m.pkl')")],
        ["app.py", extractDataFlows("app.py", "joblib.load('models/m.pkl')")],
        ["other.py", extractDataFlows("other.py", "joblib.load('elsewhere/m.pkl')")],
      ]),
    );
    expect(links).toEqual([{ writer: "src/train.py", reader: "app.py", file: "models/m.pkl" }]);
  });

  it("doesn't link a script to itself", () => {
    const source = "F='a.json'\nopen(F,'r')\nopen(F,'w')";
    expect(linkDataFlows(new Map([["a.py", extractDataFlows("a.py", source)]]))).toEqual([]);
  });
});
