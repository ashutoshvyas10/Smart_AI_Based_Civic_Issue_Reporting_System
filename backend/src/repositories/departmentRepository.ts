import { Types } from "mongoose";
import { IssueCategory } from "../constants/civic";
import { CategoryRoutingModel, ICategoryRouting } from "../models/CategoryRouting";
import { DepartmentModel, IDepartment } from "../models/Department";

export const departmentRepository = {
  async findAll(onlyActive = false): Promise<IDepartment[]> {
    const filter = onlyActive ? { isActive: true } : {};
    return DepartmentModel.find(filter).sort({ name: 1 });
  },

  async findById(id: string | Types.ObjectId): Promise<IDepartment | null> {
    return DepartmentModel.findById(id);
  },

  async findByCode(code: string): Promise<IDepartment | null> {
    return DepartmentModel.findOne({ code: code.toUpperCase() });
  },

  async create(data: {
    name: string;
    code: string;
    description?: string;
    contactEmail?: string;
    slaHours?: number;
  }): Promise<IDepartment> {
    return DepartmentModel.create(data);
  },

  async update(
    id: string,
    patch: Partial<{ name: string; description: string; contactEmail: string; slaHours: number; isActive: boolean }>
  ): Promise<IDepartment | null> {
    return DepartmentModel.findByIdAndUpdate(id, patch, { new: true, runValidators: true });
  },

  async findAllRoutings(): Promise<ICategoryRouting[]> {
    return CategoryRoutingModel.find().populate("departmentId").sort({ category: 1 });
  },

  async findRoutingByCategory(category: IssueCategory): Promise<ICategoryRouting | null> {
    return CategoryRoutingModel.findOne({ category, isActive: true }).populate("departmentId");
  },

  async upsertRouting(data: {
    category: IssueCategory;
    departmentId: Types.ObjectId;
    slaHours?: number;
    isActive?: boolean;
  }): Promise<ICategoryRouting> {
    return CategoryRoutingModel.findOneAndUpdate(
      { category: data.category },
      {
        departmentId: data.departmentId,
        slaHours: data.slaHours ?? 48,
        isActive: data.isActive ?? true,
      },
      { new: true, upsert: true, runValidators: true }
    );
  },
};
